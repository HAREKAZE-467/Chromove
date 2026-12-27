// SPDX-License-Identifier: GPL-3.0-only
// Only versioned output ownership is authoritative. Names, filenames,
// recycled paint assets and unscoped IDs never imply a design link.
export function linkedSurfaceDesign(doc,layerId){
  const target=doc?.source?.material;
  if(typeof target!=='string'||typeof layerId!=='string')return null;
  const layer=doc.paint?.layers?.find(l=>l.id===layerId);
  if(layer?.kind!=='decal'||layer.space!=='uv'||layer.projector)return null;
  const tagged=(doc.paint?.surfaceDesigns??[]).filter(d=>d.outputs?.some(o=>
    o.target===target&&o.layerId===layerId));
  // Corrupt/ambiguous old metadata fails closed instead of "opening first".
  return tagged.length===1?tagged[0]:null;
}
