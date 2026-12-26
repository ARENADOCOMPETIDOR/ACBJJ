import React from 'react';
import { CheckCircle2, Radio, ShieldCheck } from 'lucide-react';
import { ARENA_LIVE_TERMS, ARENA_LIVE_TERMS_VERSION } from '../utils/arenaLiveTerms';
type Props = { streamTitle?:string; userName?:string; requiresName?:boolean; onUserNameChange?:(name:string)=>void; checked:boolean; onCheckedChange:(checked:boolean)=>void; onAccept:()=>void; onCancel?:()=>void; accepting?:boolean; error?:string };
export default function ArenaLiveAccessNotice({streamTitle,userName='',requiresName=false,onUserNameChange,checked,onCheckedChange,onAccept,onCancel,accepting=false,error=''}:Props) {
 return (
  <div className="fixed inset-0 z-[10000020] flex items-center justify-center overflow-y-auto bg-black/90 px-3 py-5 backdrop-blur-md sm:px-6">
   <section role="dialog" aria-modal="true" aria-labelledby="arena-live-access-title" className="my-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-orange-500/30 bg-[#121416] shadow-2xl">
    <header className="border-b border-neutral-800 bg-gradient-to-r from-orange-950/60 to-red-950/40 px-5 py-5 sm:px-7">
     <div className="flex items-center gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10"><ShieldCheck className="h-6 w-6 text-orange-300" /></div><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-300">Arena do Competidor • transmissão oficial</p><h2 id="arena-live-access-title" className="mt-1 text-lg font-black uppercase text-white sm:text-xl">Antes de entrar na transmissão</h2></div></div>
     {streamTitle && <p className="mt-4 rounded-xl border border-neutral-800 bg-black/30 px-3 py-2 text-sm font-bold text-neutral-100">{streamTitle}</p>}
    </header>
    <div className="space-y-4 px-5 py-5 sm:px-7">
     <div className="flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3"><Radio className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" /><p className="text-xs leading-relaxed text-neutral-200">Você está entrando em uma transmissão oficial, disponibilizada pela Arena do Competidor para acompanhar a aula ao vivo.</p></div>
     <div className="space-y-3"><p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Regras de acesso e participação</p><ol className="space-y-2.5">
      {ARENA_LIVE_TERMS.map((term,index)=><li key={index} className="flex gap-3 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500/15 text-[11px] font-black text-orange-300">{index+1}</span><p className="text-xs leading-relaxed text-neutral-300">{term}</p></li>)}
     </ol></div>
     <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3"><p className="text-[11px] leading-relaxed text-amber-200">Este aceite registra sua ciência das regras de acesso. Ele não substitui as autorizações de uso de imagem e voz das pessoas que aparecem na transmissão; essa responsabilidade é da organização da aula.</p></div>
     <label className="block space-y-2"><span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Nome que aparecerá para os participantes</span><input value={userName} onChange={(event)=>onUserNameChange?.(event.target.value)} maxLength={80} required placeholder="Digite seu nome (ex.: Pedro)" className="w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-3 text-sm text-white outline-none focus:border-orange-500" /><span className="text-[10px] text-neutral-500">Pode ser seu primeiro nome ou um apelido. Participantes com o mesmo nome terão cores diferentes.</span></label>
     <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-neutral-700 bg-neutral-900/70 p-4"><input type="checkbox" checked={checked} onChange={(event)=>onCheckedChange(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-orange-500" /><span className="text-sm font-bold leading-relaxed text-white">Li e compreendi as regras de acesso e concordo em respeitá-las durante esta transmissão.</span></label>
     <p className="text-[10px] text-neutral-600">Registro de aceite • versão {ARENA_LIVE_TERMS_VERSION}</p>
     {error && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
     <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{onCancel && <button type="button" onClick={onCancel} className="rounded-xl border border-neutral-700 px-5 py-3 text-xs font-bold uppercase text-neutral-300 hover:bg-neutral-800">Voltar</button>}<button type="button" disabled={!checked||accepting||!userName.trim()} onClick={onAccept} className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 px-6 py-3 text-xs font-black uppercase text-white shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"><CheckCircle2 className="h-4 w-4" />{accepting?'Registrando aceite...':'Compreendo e concordo — continuar'}</button></div>
    </div>
   </section>
  </div>
 );
}
