export type ArenaCameraOverlayPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
export interface ArenaCameraOverlayRect { x:number; y:number; width:number; height:number }
export interface ArenaScreenShareComposer {
  readonly videoTrack: MediaStreamTrack;
  setCameraStream(stream: MediaStream | null, mirror?: boolean): void;
  setPosition(position: ArenaCameraOverlayPosition): void;
  stop(): void;
}
export function getArenaCameraOverlayRect(width:number,height:number,position:ArenaCameraOverlayPosition,aspect=4/3):ArenaCameraOverlayRect {
  const ratio=Number.isFinite(aspect)&&aspect>0?aspect:4/3;
  let w=Math.min(width*.28,420),h=w/ratio;
  if(h>height*.30){h=height*.30;w=h*ratio;}
  const margin=Math.max(14,Math.round(Math.min(width,height)*.025));
  return {
    x:position.endsWith('right')?width-w-margin:margin,
    y:position.startsWith('bottom')?height-h-margin:margin,
    width:w,height:h
  };
}
function createMutedVideo(stream:MediaStream):HTMLVideoElement {
  const v=document.createElement('video');
  v.autoplay=true;v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.srcObject=stream;
  Object.assign(v.style,{position:'fixed',left:'-10000px',top:'0',width:'2px',height:'2px',opacity:'0',pointerEvents:'none'});
  document.body.appendChild(v);return v;
}
async function waitForVideoFrame(video:HTMLVideoElement,timeoutMs=3500):Promise<void>{
  if(video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&video.videoWidth>0){await video.play().catch(()=>{});return;}
  await new Promise<void>(resolve=>{
    let settled=false;
    const finish=()=>{if(settled)return;settled=true;window.clearTimeout(timeout);video.removeEventListener('loadeddata',finish);resolve();};
    const timeout=window.setTimeout(finish,timeoutMs);
    video.addEventListener('loadeddata',finish,{once:true});void video.play().catch(finish);
  });
}
function roundedRect(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number):void{
  const q=Math.min(r,w/2,h/2);c.beginPath();c.moveTo(x+q,y);c.lineTo(x+w-q,y);c.quadraticCurveTo(x+w,y,x+w,y+q);
  c.lineTo(x+w,y+h-q);c.quadraticCurveTo(x+w,y+h,x+w-q,y+h);c.lineTo(x+q,y+h);
  c.quadraticCurveTo(x,y+h,x,y+h-q);c.lineTo(x,y+q);c.quadraticCurveTo(x,y,x+q,y);c.closePath();
}
export async function createArenaScreenShareComposer(
  displayStream:MediaStream,cameraStream:MediaStream|null=null,mirrorCamera=true,initialPosition:ArenaCameraOverlayPosition='top-right'
):Promise<ArenaScreenShareComposer>{
  if(typeof document==='undefined')throw new Error('Este navegador não oferece composição de vídeo para compartilhar a tela.');
  const displayTrack=displayStream.getVideoTracks().find(t=>t.readyState==='live');
  if(!displayTrack)throw new Error('O navegador não retornou vídeo da tela compartilhada.');
  const displayVideo=createMutedVideo(displayStream);
  let cameraVideo:HTMLVideoElement|null=null,mirror=mirrorCamera,position=initialPosition,stopped=false,raf=0,captured:MediaStream|null=null;
  const attachCamera=(stream:MediaStream|null,nextMirror:boolean)=>{
    if(cameraVideo){cameraVideo.pause();cameraVideo.srcObject=null;cameraVideo.remove();cameraVideo=null;}
    mirror=nextMirror;
    if(stream){cameraVideo=createMutedVideo(stream);void cameraVideo.play().catch(()=>{});}
  };
  try{
    await waitForVideoFrame(displayVideo);
    const setting=displayTrack.getSettings(),sw=Number(setting.width)||displayVideo.videoWidth||1280,sh=Number(setting.height)||displayVideo.videoHeight||720;
    const scale=Math.min(1,1920/Math.max(sw,sh));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(sw*scale));canvas.height=Math.max(1,Math.round(sh*scale));
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Não foi possível preparar a composição da transmissão.');
    captured=canvas.captureStream(24);const output=captured.getVideoTracks()[0];if(!output)throw new Error('Seu navegador não conseguiu criar o vídeo composto.');
    attachCamera(cameraStream,mirrorCamera);
    const draw=()=>{
      if(stopped)return;
      ctx.fillStyle='#050505';ctx.fillRect(0,0,canvas.width,canvas.height);
      if(displayVideo.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&displayVideo.videoWidth>0)ctx.drawImage(displayVideo,0,0,canvas.width,canvas.height);
      if(cameraVideo&&cameraVideo.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&cameraVideo.videoWidth>0){
        const settings=cameraVideo.srcObject instanceof MediaStream?cameraVideo.srcObject.getVideoTracks()[0]?.getSettings():undefined;
        const ratio=(Number(settings?.width)||cameraVideo.videoWidth)/Math.max(1,Number(settings?.height)||cameraVideo.videoHeight);
        const box=getArenaCameraOverlayRect(canvas.width,canvas.height,position,ratio),radius=Math.max(10,Math.round(box.width*.06));
        ctx.save();ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=Math.max(8,Math.round(box.width*.035));ctx.shadowOffsetY=2;
        roundedRect(ctx,box.x,box.y,box.width,box.height,radius);ctx.clip();
        if(mirror){ctx.translate(box.x+box.width,box.y);ctx.scale(-1,1);ctx.drawImage(cameraVideo,0,0,box.width,box.height);}
        else ctx.drawImage(cameraVideo,box.x,box.y,box.width,box.height);
        ctx.restore();ctx.save();ctx.strokeStyle='rgba(255,255,255,.88)';ctx.lineWidth=Math.max(2,Math.round(box.width*.009));
        roundedRect(ctx,box.x,box.y,box.width,box.height,radius);ctx.stroke();ctx.restore();
      }
      raf=window.requestAnimationFrame(draw);
    };
    draw();
    return {
      videoTrack:output,
      setCameraStream:(stream,nextMirror=true)=>attachCamera(stream,nextMirror),
      setPosition:(next)=>{position=next;},
      stop:()=>{
        if(stopped)return;stopped=true;window.cancelAnimationFrame(raf);
        captured?.getTracks().forEach(t=>t.stop());displayVideo.pause();displayVideo.srcObject=null;displayVideo.remove();
        if(cameraVideo){cameraVideo.pause();cameraVideo.srcObject=null;cameraVideo.remove();cameraVideo=null;}
      }
    };
  }catch(error){
    captured?.getTracks().forEach(t=>t.stop());displayVideo.pause();displayVideo.srcObject=null;displayVideo.remove();
    if(cameraVideo){cameraVideo.pause();cameraVideo.srcObject=null;cameraVideo.remove();}
    throw error;
  }
}
