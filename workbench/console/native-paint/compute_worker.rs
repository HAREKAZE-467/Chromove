// SPDX-License-Identifier: GPL-3.0-only
//! Stateless, length-prefixed requests. No project commits, retries or retained state.
use std::io::{self, Read, Write};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn dispatch(command: &[u8], input: &[u8], out: &mut Vec<u8>) -> Result<()> {
    use arachne_paint::design_index::{admission, contract, group};
    match command {
        b"design-job-v1" => crate::design_job::run(input, out),
        b"design-index" => contract::run(input, out),
        b"design-check" => admission::run(input, out),
        b"design-group" => group::run(input, out),
        b"mesh-assembly" => arachne_paint::object_edit::run(input, out),
        b"mesh-weld" => crate::mesh_weld::run(input, out),
        b"mesh-delete" => crate::mesh_delete::run(input, out),
        b"mesh-intersect" => crate::mesh_intersect::run(input, out),
        b"agent-plan" => {
            let plan = crate::agent_plan::read(input)?;
            serde_json::to_writer(out, &plan)?;
            Ok(())
        }
        _ => Err("未知的只读计算命令".into()),
    }
}

fn frame(input: &mut impl Read, limit: usize) -> Result<Vec<u8>> {
    let mut size = [0; 4];
    input.read_exact(&mut size)?;
    let n = u32::from_be_bytes(size) as usize;
    if n > limit { return Err("计算请求过大".into()); }
    let mut bytes = Vec::new();
    input.take(n as u64).read_to_end(&mut bytes)?;
    if bytes.len() != n { return Err("计算数据不完整".into()); }
    Ok(bytes)
}

pub fn run(mut input: impl io::BufRead, mut output: impl Write) -> Result<()> {
    while !input.fill_buf()?.is_empty() {
        let name = frame(&mut input, 64)?;
        let request = frame(&mut input, 512 * 1024 * 1024)?;
        let mut payload = vec![0u8];
        if let Err(error) = dispatch(&name, &request, &mut payload) {
            payload.clear();
            payload.push(1);
            payload.extend_from_slice(error.to_string().as_bytes());
        }
        let size = u32::try_from(payload.len())?;
        output.write_all(&size.to_be_bytes())?;
        output.write_all(&payload)?;
        output.flush()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_writes_and_errors_do_not_poison_next_request() {
        let mut stream = vec![];
        for bytes in [b"project-storage".as_slice(), b"{}", b"agent-plan",
            br#"{"revision":3,"name":"chromove_project","args":{"operation":"undo"}}"#] {
            stream.extend_from_slice(&(bytes.len() as u32).to_be_bytes());
            stream.extend_from_slice(bytes);
        }
        let mut replies = vec![];
        run(&stream[..], &mut replies).unwrap();
        let mut rest = &replies[..];
        assert_eq!(frame(&mut rest, 1024).unwrap()[0], 1);
        assert_eq!(frame(&mut rest, 1024).unwrap()[0], 0);
        assert!(rest.is_empty());
        assert!(run(&stream[..stream.len()-1], io::sink()).is_err());
    }
}
