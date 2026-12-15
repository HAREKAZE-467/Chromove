// SPDX-License-Identifier: GPL-3.0-only
// Use a surface-relative tangent, as in WT SKIN GO's two-point placement.
import {Vector3} from 'three';

export function isDecalProjectionUpdate(operation){
  if(Array.isArray(operation))return operation.length>0&&operation.length<=128&&
    operation.every(op=>!Array.isArray(op)&&isDecalProjectionUpdate(op))&&
    new Set(operation.map(op=>op.id)).size===operation.length;
  return operation?.op==='update'&&typeof operation.id==='string'&&
    !!operation.patch?.projector&&Object.keys(operation.patch).length===1;
}

export function directedProjector(projector, first, second) {
  const normal = new Vector3(...first.normal).normalize();
  const direction = new Vector3(...second.point).sub(new Vector3(...first.point));
  direction.addScaledVector(normal, -direction.dot(normal));
  if (normal.lengthSq() < .5 || direction.length() < Math.max(projector.size * .01, 1e-6))
    throw Error('两点在表面上的距离太近，请重新点选方向');
  const up = normal.clone().cross(direction.normalize()).normalize();
  return {...projector, center: [...first.point], normal: normal.toArray(), up: up.toArray(), rotation: 0};
}
