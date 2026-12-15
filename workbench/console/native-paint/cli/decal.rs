// SPDX-License-Identifier: GPL-3.0-only
use super::{access, local_workbench, location, workspace, Access, Error};
use clap::Subcommand;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};
use std::path::PathBuf;

#[derive(Subcommand)]
pub(super) enum Decal {
    #[command(hide = true)]
    Brief,
    /// 查询当前工作副本中的图片贴花、修订号及可编辑状态
    List { #[arg(long)] slot: Option<String> },
    /// 请求工作台定位图层，用户正在编辑时保留当前焦点
    Select {
        #[arg(long)]
        slot: Option<String>,
        #[arg(long)]
        layer_id: String,
        #[arg(long)]
        if_revision: u64,
        #[arg(long)]
        request_id: String,
    },
    /// 回读执行过程（游标与工程修订号分开）
    Trace {
        #[arg(long, default_value_t = 0)]
        cursor: u64,
        #[arg(long)]
        request_id: Option<String>,
    },
    /// 移动及等比缩放一张贴花。UV 使用归一化偏移，投射使用模型坐标偏移
    Transform {
        #[arg(long)]
        slot: Option<String>,
        #[arg(long)]
        layer_id: String,
        #[arg(long, value_parser = ["uv", "projector"])]
        space: String,
        #[arg(long)]
        if_revision: u64,
        #[arg(long)]
        request_id: String,
        #[arg(long, default_value_t = 0.0, allow_negative_numbers = true)]
        dx: f64,
        #[arg(long, default_value_t = 0.0, allow_negative_numbers = true)]
        dy: f64,
        #[arg(long, default_value_t = 0.0, allow_negative_numbers = true)]
        dz: f64,
        #[arg(long, default_value_t = 1.0)]
        scale_by: f64,
        #[arg(long)]
        image: Option<String>,
        /// 只计算变换结果，保留当前工程
        #[arg(long)]
        dry_run: bool,
    },
    /// 从 JSON 文件读取同一修订上的贴花变换数组，一次提交
    Batch {
        #[arg(long)]
        slot: Option<String>,
        #[arg(long)]
        file: PathBuf,
        #[arg(long)]
        if_revision: u64,
        #[arg(long)]
        request_id: String,
        #[arg(long)]
        dry_run: bool,
    },
    /// 将贴花调整列表送入创作助手，等待用户审阅。每个图层一步
    Propose {
        #[arg(long)]
        slot: Option<String>,
        #[arg(long)]
        file: PathBuf,
        #[arg(long)]
        if_revision: u64,
        #[arg(long)]
        request_id: String,
    },
    /// 查询此提案在创作助手中的状态和已完成步骤
    Progress {
        #[arg(long)]
        request_id: String,
    },
    /// 查询当前工作台进程保留的贴花事件
    Events {
        #[arg(long)]
        since: u64,
    },
    /// 只撤销最近一次贴花提交，必须指定原请求编号
    Undo {
        #[arg(long)]
        if_revision: u64,
        #[arg(long)]
        request_id: String,
    },
    /// 固定工程和服务，按行读写 JSON，标准输入关闭时退出
    Serve,
}

fn read_moves(file: PathBuf) -> Result<Value, Error> {
    if std::fs::metadata(&file).map_err(Error::io)?.len() > 32768 {
        return Err(Error::new("usage", "批量文件过大"));
    }
    serde_json::from_slice(&std::fs::read(file).map_err(Error::io)?)
        .map_err(|e| Error::new("usage", e.to_string()))
}

pub(super) fn run(
    project: Option<&str>,
    data: Option<PathBuf>,
    action: Decal,
) -> Result<Value, Error> {
    let (data, id) = location(project, data, false)?;
    let data = data.canonicalize().map_err(Error::io)?;
    let Access::Desktop(owner) = access(&data)? else {
        return Err(Error::new("offline", "请先打开目标工作台"));
    };
    let client = local_workbench::Workbench::from_url(&owner.url).map_err(Error::io)?;
    let build_id = super::build_id(&workspace()?)?;
    let call = |request: Value| {
        let input = json!({
            "data":data, "version":local_workbench::app_version(), "buildId":build_id,
            "project":id, "request":request
        });
        client.post("/api/cli/decal", input.as_object().unwrap().clone()).map_err(|e| {
            serde_json::from_str::<Error>(&e.to_string())
                .unwrap_or_else(|_| Error::new("service", e.to_string()))
        })
    };
    let body = match action {
        Decal::Brief => json!({"action":"brief"}),
        Decal::List { slot } => json!({"action":"list","slot":slot}),
        Decal::Select { slot, layer_id, if_revision, request_id } => json!({
            "action":"select","slot":slot, "id":layer_id, "revision":if_revision, "requestId":request_id
        }),
        Decal::Trace { cursor, request_id } => {
            json!({"action":"trace", "cursor":cursor, "requestId":request_id})
        }
        Decal::Events { since } => json!({"action":"events","since":since}),
        Decal::Undo { if_revision, request_id } => {
            json!({"action":"undo","revision":if_revision,"requestId":request_id})
        }
        Decal::Transform { slot,
            layer_id, space, if_revision, request_id, dx, dy, dz, scale_by, image, dry_run,
        } => {
            if ![dx, dy, dz, scale_by].iter().all(|n| n.is_finite()) {
                return Err(Error::new("usage", "需要有限数值"));
            }
            json!({
                "action":"transform","slot":slot, "revision":if_revision, "requestId":request_id, "dryRun":dry_run,
                "moves":[{"id":layer_id,"space":space,"delta":[dx,dy,dz],"scaleBy":scale_by,"image":image}]
            })
        }
        Decal::Progress { request_id } => json!({"action":"progress","requestId":request_id}),
        Decal::Propose { slot, file, if_revision, request_id } => {
            let moves = read_moves(file)?;
            json!({"action":"propose","slot":slot,"revision":if_revision,"requestId":request_id,"moves":moves})
        }
        Decal::Batch { slot, file, if_revision, request_id, dry_run } => {
            let moves = read_moves(file)?;
            json!({
                "action":"transform","slot":slot, "revision":if_revision, "requestId":request_id,
                "dryRun":dry_run, "moves":moves
            })
        }
        Decal::Serve => {
            let mut out = io::stdout().lock();
            for line in io::stdin().lock().lines() {
                let line = line.map_err(Error::io)?;
                let answer = match serde_json::from_str(&line) {
                    Ok(request) if line.len() <= 49152 => match call(request) {
                        Ok(value) => value,
                        Err(error) => json!({"error":error}),
                    },
                    _ => json!({"error":{"code":"usage","message":"无效的 JSON 行或超过大小限制"}}),
                };
                writeln!(out, "{answer}").and_then(|_| out.flush()).map_err(Error::io)?;
            }
            return Ok(Value::Null);
        }
    };
    let mut body = body;
    if body["slot"].is_null() { body.as_object_mut().unwrap().remove("slot"); }
    call(body)
}
