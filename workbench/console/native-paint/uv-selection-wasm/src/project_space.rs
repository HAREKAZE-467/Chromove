use super::material_graph::working_space_label;
use std::collections::BTreeSet;
const INVALID: &str = "工作色域或颜色数值无效";
pub(crate) fn project_space(mut spaces: BTreeSet<String>) -> Result<String, &'static str> {
    spaces.remove("linear");
    if spaces.iter().any(|space| working_space_label(space).is_none()) {
        return Err(INVALID);
    }
    if spaces.len() < 2 {
        return Ok(spaces.into_iter().next().unwrap_or_else(|| "srgb".into()));
    }
    spaces.retain(|space| !matches!(space.as_str(), "gray-g22" | "gray-linear"));
    if spaces.len() < 2 {
        return Ok(spaces.into_iter().next().unwrap_or_else(|| "gray-g22".into()));
    }
    let rec709 = |space: &str| matches!(space, "srgb" | "linear-srgb" | "rec709" | "rec709-g24");
    let target = if spaces.iter().all(|space| rec709(space)) {
        "srgb"
    } else if spaces.iter().all(|space| rec709(space) || matches!(space.as_str(), "display-p3" | "linear-p3")) {
        "display-p3"
    } else {
        // AP0 has the broadest built-in RGB primaries for mixed wide-gamut projects.
        "aces2065-1"
    };
    Ok(target.into())
}
