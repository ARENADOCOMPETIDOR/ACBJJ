import type { CSSProperties } from 'react';
export type ArenaVideoOrientation = 'portrait' | 'landscape';
export function getArenaOrientationVideoStyle(sourceWidth:number, sourceHeight:number, orientation:ArenaVideoOrientation, mirror=false): CSSProperties {
  const hasDimensions = sourceWidth > 0 && sourceHeight > 0;
  const sourceIsLandscape = hasDimensions ? sourceWidth >= sourceHeight : orientation === 'landscape';
  const targetIsLandscape = orientation === 'landscape';
  const mirrorTransform = mirror ? ' scaleX(-1)' : '';
  if (hasDimensions && sourceIsLandscape !== targetIsLandscape) {
    return { position:'absolute', top:'50%', left:'50%', width:targetIsLandscape?'56.25%':'177.78%', height:targetIsLandscape?'177.78%':'56.25%', objectFit:'contain', transform:'translate(-50%, -50%) rotate(90deg)' + mirrorTransform };
  }
  return { position:'relative', width:'100%', height:'100%', objectFit:'contain', transform:mirror?'scaleX(-1)':'none' };
}
