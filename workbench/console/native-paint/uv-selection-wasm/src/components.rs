// SPDX-License-Identifier: GPL-3.0-only
//! Resolve linked groups on stable material layer IDs without copying stroke data.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
type Result<T> = std::result::Result<T, &'static str>;
const BAD: &str = "组件关联无效，请先解除关联再调整组结构";
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Layer {
    id: String,
    kind: String,
    parent_id: Option<String>,
    instance_id: Option<String>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    source: String,
    target: String,
    #[serde(default)]
    overrides: BTreeSet<String>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Master {
    id: String,
    members: Vec<String>,
    instances: Vec<Vec<Link>>,
}
#[derive(Deserialize)]
struct Input {
    layers: Vec<Layer>,
    groups: Vec<Master>,
    action: String,
    #[serde(default)]
    id: String,
    #[serde(default)]
    copies: Vec<Link>,
    #[serde(default)]
    keys: Vec<String>,
}
fn shared(s: &str) -> bool {
    matches!(
        s,
        "opacity"
            | "visible"
            | "blend"
            | "image"
            | "scale"
            | "rotation"
            | "x"
            | "y"
            | "projector"
            | "stretch"
            | "warp"
            | "materialId"
            | "maskBase"
            | "maskEnabled"
            | "mirrorX"
            | "mirrorY"
            | "values.color"
            | "values.metallic"
            | "values.roughness"
            | "values.height"
            | "values.normal"
            | "values.emission"
            | "channels.color"
            | "channels.metallic"
            | "channels.roughness"
            | "channels.height"
            | "channels.normal"
            | "channels.emission"
    )
}
fn subtree(layers: &[Layer], root: &str) -> Result<BTreeSet<String>> {
    if !layers.iter().any(|l| l.id == root && l.kind == "group") {
        return Err(BAD);
    }
    let mut set = BTreeSet::from([root.to_string()]);
    loop {
        let mut changed = false;
        for l in layers {
            if l.parent_id.as_ref().is_some_and(|p| set.contains(p)) {
                changed |= set.insert(l.id.clone());
            }
        }
        if !changed {
            return Ok(set);
        }
    }
}
fn validate(layers: &[Layer], groups: &[Master]) -> Result<()> {
    let index: BTreeMap<_, _> = layers.iter().map(|l| (&l.id, l)).collect();
    let mut used = BTreeSet::new();
    if index.len() != layers.len() || groups.len() > layers.len() {
        return Err(BAD);
    }
    for group in groups {
        let members = subtree(layers, &group.id)?;
        if members.len() < 2 || members.len() != group.members.len() {
            return Err(BAD);
        }
        for id in &group.members {
            if !members.contains(id)
                || !used.insert(id)
                || index[id].instance_id.is_some()
                || id.starts_with("surface-")
            {
                return Err(BAD);
            }
        }
        for links in &group.instances {
            let map: BTreeMap<_, _> = links.iter().map(|l| (&l.source, &l.target)).collect();
            let root = map.get(&group.id).ok_or(BAD)?;
            let targets = subtree(layers, root)?;
            if links.len() != members.len()
                || map.len() != links.len()
                || targets.len() != links.len()
            {
                return Err(BAD);
            }
            for l in links {
                if !members.contains(&l.source)
                    || !targets.contains(&l.target)
                    || !used.insert(&l.target)
                    || l.overrides.iter().any(|s| !shared(s))
                {
                    return Err(BAD);
                }
                let a = index[&l.source];
                let b = index[&l.target];
                if a.kind != b.kind || b.instance_id.is_some() || b.id.starts_with("surface-") {
                    return Err(BAD);
                }
                if a.id != group.id
                    && a.parent_id.as_ref().and_then(|p| map.get(p)).copied()
                        != b.parent_id.as_ref()
                {
                    return Err(BAD);
                }
            }
        }
    }
    Ok(())
}
fn plan(
    Input {
        mut groups,
        layers,
        id,
        action,
        copies,
        keys,
    }: Input,
) -> Result<Value> {
    let mut edits = vec![];
    match action.as_str() {
        "validate" => {}
        "create" => {
            let members = subtree(&layers, &id)?;
            if members.len() < 2 {
                return Err("请先将图层编入非空组");
            }
            groups.push(Master {
                id,
                members: members.into_iter().collect(),
                instances: vec![],
            });
        }
        "copy" => groups
            .iter_mut()
            .find(|g| g.id == id)
            .ok_or(BAD)?
            .instances
            .push(copies),
        "detach" if groups.iter().any(|g| g.id == id) => groups.retain(|g| g.id != id),
        "reset" | "detach" => {
            let mut found = false;
            for g in &mut groups {
                if let Some(i) = g
                    .instances
                    .iter()
                    .position(|ls| ls.iter().any(|l| l.target == id))
                {
                    found = true;
                    if action == "detach" {
                        g.instances.remove(i);
                    } else {
                        for l in &mut g.instances[i] {
                            if !l.overrides.is_empty() {
                                edits.push(json!([l.source, l.target, l.overrides]));
                                l.overrides.clear();
                            }
                        }
                    }
                    break;
                }
            }
            if !found {
                return Err(BAD);
            }
        }
        "update" => {
            for g in &mut groups {
                for links in &mut g.instances {
                    for l in links {
                        if l.target == id {
                            l.overrides
                                .extend(keys.iter().filter(|k| shared(k)).cloned());
                        }
                        if l.source == id {
                            let next: Vec<_> = keys
                                .iter()
                                .filter(|k| shared(k) && !l.overrides.contains(*k))
                                .collect();
                            if !next.is_empty() {
                                edits.push(json!([l.source, l.target, next]));
                            }
                        }
                    }
                }
            }
        }
        _ => return Err("未知组件操作"),
    }
    validate(&layers, &groups)?;
    Ok(json!({"groups":groups,"edits":edits}))
}
pub(super) fn process(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes)
        .map_err(|_| BAD)
        .and_then(plan)
        .unwrap_or_else(|error| json!({"error":error}))
}
