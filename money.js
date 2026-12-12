/* Money: the income page (daily goal, project income spread over its days, allocation wallets)
   and the wallet page (USD and SDG accounts with income/expense logging on one screen).
   Loaded before the main script; only defines functions, so it reads S and the helpers at call time.

   Data (all inside S, so cloud sync carries it):
   S.inc  = [{id,d,a,ch,mo,cat,note,s?,e?}]  income; s..e is the project's span (defaults to d..d)
   S.wd   = [{id,d,w:'me'|'ch'|'mo',a,t:'out'|'in',note}]  deductions from / top-ups of a wallet
   S.dgoal, S.dgNet                          daily income goal, and whether it counts only "my" share
   S.fx   = {accs,tx:[{id,d,acc,type:'exp'|'inc'|'xfer',a,cat,note,to,a2}],ec,ic,rate} */

const D0=s=>new Date(s+'T00:00'),addD=(s,n)=>{const d=D0(s);d.setDate(d.getDate()+n);return iso(d)};
const nf=(n,dp)=>(+n||0).toLocaleString('en-US',{maximumFractionDigits:dp==null?(Math.abs(n)<100?2:0):dp});
const W3=[['me','محفظتي','#2f8f5b'],['ch','الأعمال الخيرية','#c58a1b'],['mo','أمي','#b04a7a']];
const wName=w=>(W3.find(x=>x[0]==w)||[])[1]||w;

/* ---------- income: spreading, averages, wallets ---------- */
const span=x=>{const s=x.s||x.d,e=x.e&&x.e>=s?x.e:s;return{s,e,n:Math.min(400,Math.max(1,Math.round((D0(e)-D0(s))/DAY)+1))}};
// amount earned per calendar day, each income spread evenly over its project's days
function earned(net){const m={};for(const x of S.inc){const {s,n}=span(x),v=net?sp(x).me:x.a,per=v/n;let d=D0(s);for(let i=0;i<n;i++){const k=iso(d);m[k]=(m[k]||0)+per;d.setDate(d.getDate()+1)}}return m}
function roll(net){const m=earned(net),t=iso(new Date()),days=[];let tot=0;for(let i=29;i>=0;i--){const k=addD(t,-i),v=m[k]||0;days.push([k,v]);tot+=v}return{tot,avg:tot/30,days,today:m[t]||0,m}}
function wallets(){const w={me:0,ch:0,mo:0};S.inc.forEach(x=>{const s=sp(x);w.me+=s.me;w.ch+=s.ch;w.mo+=s.mo});(S.wd||[]).forEach(t=>{if(w[t.w]!=null)w[t.w]+=t.t=='in'?t.a:-t.a});return w}
// month by month: what came in, what went out, and the balance carried forward
function ledger(){const by={},add=(m,k,v)=>{(by[m]=by[m]||{i:0,o:0})[k]+=v};
 S.inc.forEach(x=>add(x.d.slice(0,7),'i',x.a));(S.wd||[]).forEach(t=>add(t.d.slice(0,7),t.t=='in'?'i':'o',t.a));
 const ms=Object.keys(by).sort(),cur=mon();if(!ms.length)return[];let m=ms[0],bal=0;const out=[];
 while(m<=cur||m<=ms[ms.length-1]){const r=by[m]||{i:0,o:0},op=bal;bal+=r.i-r.o;out.push({m,op,i:r.i,o:r.o,cl:bal});const [y,mm]=m.split('-').map(Number),d=new Date(y,mm,1);m=d.getFullYear()+'-'+pad(d.getMonth()+1)}
 return out.reverse()}
const dS=k=>D0(k).toLocaleDateString(LOC,{day:'numeric',month:'short'});
const mLabel=m=>{const [y,mm]=m.split('-').map(Number);return new Date(y,mm-1,1).toLocaleDateString(LOC,{month:'long',year:'numeric'})};
function earnedMonth(m,E){let v=0;for(const k in E)if(k.startsWith(m))v+=E[k];return v}

/* goal ring (SVG) */
const ring2=(p,c,sz=118)=>{const r=42,C=2*Math.PI*r,d=Math.min(1,Math.max(0,p))*C;return `<svg viewBox="0 0 100 100" width="${sz}" height="${sz}" style="transform:rotate(-90deg);flex:none"><circle cx="50" cy="50" r="${r}" fill="none" stroke-width="9" style="stroke:var(--soft)"/><circle cx="50" cy="50" r="${r}" fill="none" stroke-width="9" stroke-linecap="round" style="stroke:${c};transition:stroke-dasharray .8s;opacity:${d?1:0}" stroke-dasharray="${d} ${C}"/></svg>`};
const gColor=p=>p>=1?'var(--pos)':p>=.6?'#c58a1b':'var(--neg)';

/* dashboard mini card */
function dashMoney(){const el=$('dMon');if(!el)return;const g=num(S.dgoal),R=roll(S.dgNet),p=g?R.avg/g:0,W=wallets(),tot=W.me+W.ch+W.mo;
 el.innerHTML=`<div class="row sp"><h2 style="margin:0">الهدف المالي اليومي</h2><span class="sub">آخر 30 يومًا</span></div>
 <div class="row" style="gap:16px;margin-top:10px;align-items:center"><div class="rg">${ring2(p,gColor(p),92)}<b>${g?Math.round(p*100)+'%':'—'}</b></div>
 <div style="flex:1"><div class="sub">متوسط دخلك اليومي</div><div class="big" style="font-size:26px">${fmt(R.avg)}</div><div class="sub">${g?`الهدف ${fmt(g)} يوميًا`:'حدد هدفك اليومي من صفحة الدخل'}</div></div></div>
 <div class="mrow"><span>الرصيد الكلي</span><b>${fmt(tot)}</b></div>`}

/* ---------- income page ---------- */
let incSpan=1;
function incR(){if(!$('p4'))return;const g=num(S.dgoal),R=roll(S.dgNet),p=g?R.avg/g:0,W=wallets(),tot=W.me+W.ch+W.mo;
 // wallets at the top
 $('wTot').textContent=fmt(tot);
 $('wGrid').innerHTML=W3.map(([k,n,c])=>`<button class="wal" style="--wc:${c}" onclick="wSheet('${k}')"><span class="sub">${n}</span><b>${fmt(W[k])}</b><small>اضغط للخصم</small></button>`).join('');
 // daily goal
 const gap=g-R.avg;
 $('gCard').innerHTML=`<div class="row sp"><h2 style="margin:0">الهدف اليومي</h2><button class="x" onclick="goalEdit()">${g?'تعديل الهدف':'تحديد الهدف'}</button></div>
  <div class="row" style="gap:18px;align-items:center;margin-top:8px"><div class="rg">${ring2(p,gColor(p))}<b>${g?Math.round(p*100)+'%':'—'}</b></div>
  <div style="flex:1;min-width:0"><div class="sub">متوسط دخلك اليومي (آخر 30 يومًا)</div><div class="big">${fmt(R.avg)}</div>
  <div class="sub">${g?`من هدف ${fmt(g)} يوميًا`:'حدد المبلغ الذي يكفيك يوميًا'}${S.dgNet?' · نصيبك فقط':''}</div></div></div>
  <div class="g3 st" style="margin-top:14px"><div><div class="sub">حققت اليوم</div><b>${fmt(R.today)}</b></div><div><div class="sub">آخر 30 يومًا</div><b>${fmt(R.tot)}</b></div><div><div class="sub">${!g?'الهدف الشهري':gap>0?'ينقصك يوميًا':'فوق الهدف'}</div><b style="color:${!g?'inherit':gap>0?'var(--neg)':'var(--pos)'}">${g?fmt(Math.abs(gap)):'—'}</b></div></div>
  ${days30(R.days,g)}`;
 // add form preview + category list
 const cur=$('iC').value;$('iC').innerHTML=S.cats.map(c=>`<option ${c==cur?'selected':''}>${esc(c)}</option>`).join('');
 if(!$('iE2').value){const t=iso(new Date());$('iE2').value=t;$('iS').value=t}
 $('iSplit').textContent=`لي ${100-S.split.ch-S.split.mo}% · أعمال خيرية ${S.split.ch}% · أمي ${S.split.mo}%`;prev();
 // ledger
 const L=ledger();$('iLed').innerHTML=L.length?`<div class="led"><div class="lh"><span>الشهر</span><span>دخل</span><span>خصم</span><span>الرصيد</span></div>${L.slice(0,12).map(r=>`<div><span>${mLabel(r.m)}</span><span style="color:var(--pos)">${nf(r.i,0)}</span><span style="color:var(--neg)">${r.o?nf(r.o,0):'—'}</span><b>${nf(r.cl,0)}</b></div>`).join('')}</div><div class="sub" style="margin-top:8px">رصيد كل شهر يُرحَّل إلى الشهر التالي. المبالغ بـ${esc(S.cur)}.</div>`:'<div class="empty">سجّل أول دخل ليبدأ الرصيد.</div>';
 // 6-month earned chart and sources
 const now=new Date(),E=R.m,v=[],l=[];for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);v.push(earnedMonth(iso(d).slice(0,7),E));l.push(d.toLocaleDateString(LOC,{month:'short'}))}$('iCh6').innerHTML=barsSVG(v,l);
 const by={},cut=addD(iso(now),-29);S.inc.forEach(x=>{const {s,e}=span(x);if(e>=cut)by[x.cat]=(by[x.cat]||0)+x.a});const top=Object.entries(by).sort((a,b)=>b[1]-a[1]),TT=top.reduce((a,b)=>a+b[1],0);
 $('iTop').innerHTML=top.length?donut(top)+`<div>${top.map((c,i)=>`<div class="item" style="gap:14px"><span><i class="sw" style="background:${COL[i%5]}"></i>${esc(c[0])}</span><span>${fmt(c[1])} · ${Math.round(c[1]/TT*100)}%</span></div>`).join('')}</div>`:'<div class="sub">لا دخل خلال آخر 30 يومًا.</div>';
 // recent activity
 const act=[...S.inc.map(x=>({k:'i',d:x.d,id:x.id,x})),...(S.wd||[]).map(t=>({k:'w',d:t.d,id:t.id,x:t}))].sort((a,b)=>b.d.localeCompare(a.d)||b.id-a.id).slice(0,15);
 $('iL').innerHTML=act.map(r=>{if(r.k=='i'){const x=r.x,s=sp(x),sn=span(x);return `<div class="item"><span class="tx"><b>+${fmt(x.a)}</b> · ${esc(x.cat)}${x.note?' · '+esc(x.note):''}<small>${sn.n>1?`${sn.n} يوم (${dS(sn.s)} – ${dS(sn.e)}) · ${fmt(x.a/sn.n)} يوميًا · `:''}لي ${fmt(s.me)} · خيرية ${fmt(s.ch)} · أمي ${fmt(s.mo)}</small></span><span class="sub" style="flex:none">${x.d}<button class="x" onclick="delInc(${x.id})">حذف</button></span></div>`}
  const t=r.x;return `<div class="item"><span class="tx"><b style="color:${t.t=='in'?'var(--pos)':'var(--neg)'}">${t.t=='in'?'+':'−'}${fmt(t.a)}</b> · ${wName(t.w)}${t.note?' · '+esc(t.note):''}<small>${t.t=='in'?'إضافة رصيد':'خصم من المحفظة'}</small></span><span class="sub" style="flex:none">${t.d}<button class="x" onclick="delWd(${t.id})">حذف</button></span></div>`}).join('')||'<div class="sub">لا شيء بعد.</div>';
 planR()}
// 30 bars of daily earnings with the goal as a line
function days30(days,g){const mx=Math.max(g,...days.map(d=>d[1]),1),h=64;
 return `<div class="d30" aria-label="الدخل اليومي آخر 30 يومًا">${g?`<u style="bottom:${g/mx*h}px"></u>`:''}${days.map(([k,v])=>`<i title="${k} · ${nf(v)}" style="height:${Math.max(2,v/mx*h)}px;background:${!g?'var(--ink)':v>=g?'var(--pos)':v>0?'var(--c3)':'var(--line)'}"></i>`).join('')}</div><div class="hrs"><span>قبل 30 يومًا</span><span>اليوم</span></div>`}
function setSpan(n){incSpan=n;const e=$('iE2').value||iso(new Date());$('iS').value=addD(e,-(n-1));document.querySelectorAll('#iSp .chip').forEach(b=>b.classList.toggle('on',+b.dataset.n==n));prev()}
function prev(){const a=num($('iA').value),s=$('iS').value,e=$('iE2').value,n=s&&e&&e>=s?Math.round((D0(e)-D0(s))/DAY)+1:1;
 document.querySelectorAll('#iSp .chip').forEach(b=>b.classList.toggle('on',+b.dataset.n==n));
 $('iPrev').innerHTML=a?`<div class="pv"><span>${n>1?`يُوزَّع على ${n} يوم`:'يُحتسب ليوم واحد'}</span><b>${fmt(a/n)} يوميًا</b></div><div class="sub">لي ${fmt(a*(1-(S.split.ch+S.split.mo)/100))} · أعمال خيرية ${fmt(a*S.split.ch/100)} · أمي ${fmt(a*S.split.mo/100)}</div>`:''}
function addInc(){const a=num($('iA').value);if(!a)return toast('أدخل المبلغ');let s=$('iS').value,e=$('iE2').value||iso(new Date());if(!s||s>e)s=e;
 S.inc.push({id:Date.now(),d:e,s,e,a,ch:a*S.split.ch/100,mo:a*S.split.mo/100,cat:$('iC').value,note:$('iNo').value.trim()});
 $('iA').value=$('iNo').value='';save();incR();calc();toast('تمت الإضافة وتوزيعها على المحافظ')}
function delInc(id){if(!confirm('حذف هذا الدخل؟'))return;S.inc=S.inc.filter(y=>y.id!=id);save();incR();calc()}
function delWd(id){if(!confirm('حذف هذه العملية؟'))return;S.wd=S.wd.filter(y=>y.id!=id);save();incR();calc()}
function goalEdit(){const v=prompt('كم تحتاج يوميًا ليكفيك؟ (بـ'+S.cur+')',S.dgoal||'');if(v==null)return;S.dgoal=Math.max(0,num(v));save();incR();calc()}

/* sheets (shared container) */
const shOpen=h=>{$('mSh').innerHTML=h;$('mShd').classList.add('on')},shClose=()=>$('mShd').classList.remove('on');
function wSheet(w){const W=wallets();shOpen(`<div class="eb" style="text-align:center">${wName(w)}</div><div class="big" style="text-align:center;margin:4px 0 12px">${fmt(W[w])}</div>
 <div class="seg" id="wT"><button class="on" data-t="out" onclick="segPick(this)">خصم</button><button data-t="in" onclick="segPick(this)">إضافة رصيد</button></div>
 <label style="margin-top:12px">المبلغ<input type="number" inputmode="decimal" id="wA" autofocus></label><label style="margin-top:8px">ملاحظة<input id="wN" placeholder="مثال: صدقة الجمعة، مصروف أمي…"></label>
 <label style="margin-top:8px">التاريخ<input type="date" id="wD" value="${iso(new Date())}"></label>
 <button class="btn" onclick="wSave('${w}')">حفظ</button>${(S.wd||[]).filter(t=>t.w==w).length?`<div class="gh" style="padding-top:14px">آخر العمليات</div>${S.wd.filter(t=>t.w==w).slice(-5).reverse().map(t=>`<div class="item"><span>${t.t=='in'?'+':'−'}${fmt(t.a)} ${esc(t.note||'')}</span><span class="sub">${t.d}</span></div>`).join('')}`:''}`);setTimeout(()=>$('wA')&&$('wA').focus(),250)}
const segPick=b=>{b.parentNode.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x==b))};
function wSave(w){const a=num($('wA').value);if(a<=0)return toast('أدخل المبلغ');const t=$('wT').querySelector('.on').dataset.t;
 (S.wd=S.wd||[]).push({id:Date.now(),d:$('wD').value||iso(new Date()),w,a,t,note:$('wN').value.trim()});save();shClose();incR();calc();toast(t=='in'?'أُضيف الرصيد':'تم الخصم من '+wName(w))}

/* freedom number and transition goal (moved from the dashboard) */
function planR(){if(!$('fn'))return;const R=roll(),mo=sum(S.cm),fn=mo*(1+num(S.buf)/100),m30=R.tot,p=fn?Math.min(100,m30/fn*100):0,now=new Date();
 $('fn').textContent=fmt(fn)+' / شهر';$('fnT').textContent=`تكلفة المعيشة ${fmt(mo)} + هامش أمان ${S.buf}%`;$('fnB').style.width=p+'%';$('fnI').textContent=`دخل آخر 30 يومًا ${fmt(m30)} = ${Math.round(p)}% من رقم الحرية`+(fn?` · يعادل ${fmt(fn/30)} يوميًا`:'');
 const one=sum(S.c1),g=one+mo*S.run,rem=Math.max(0,g-S.saved);$('goal').textContent=fmt(g);$('goalB').style.width=(g?Math.min(100,S.saved/g*100):0)+'%';let t=`المدخر ${fmt(S.saved)} · المتبقي ${fmt(rem)}`;if(S.move&&rem>0){const mm=Math.max(1,(new Date(S.move+'T00:00')-now)/DAY/30.4);t+=` · تحتاج ادخار ${fmt(rem/mm)} شهريًا`}$('goalT').textContent=t;
 $('fin').textContent=`لمرة واحدة: ${fmt(one)} (سفر ${fmt(num(S.c1.visa)+num(S.c1.ticket))}) + ${S.run} أشهر × ${fmt(mo)} = ${fmt(mo*S.run)}`}

/* ---------- wallet page (USD / SDG) ---------- */
const FX={acc:'',per:'m',off:0,list:'cat'};let TXS=null;
const CC=['#e2574c','#f0a030','#3a9ad9','#8e5bd6','#2fb38a','#d65b9b','#6c7a89','#c9a227','#4bb3c9','#9aa53a','#a0522d','#5468d4'];
const acc=id=>S.fx.accs.find(a=>a.id==id)||S.fx.accs[0],fc=(n,id)=>nf(n)+' '+acc(id).c;
function accBal(id){let b=0;for(const t of S.fx.tx){if(t.acc==id)b+=t.type=='inc'?t.a:-t.a;if(t.type=='xfer'&&t.to==id)b+=num(t.a2)||t.a}return b}
function prange(){const n=new Date();n.setHours(0,0,0,0);const o=FX.off;let s,e,l;
 if(FX.per=='d'){s=new Date(n);s.setDate(s.getDate()+o);e=new Date(s);e.setDate(e.getDate()+1);l=o==0?'اليوم':o==-1?'أمس':s.toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'short'})}
 else if(FX.per=='w'){s=new Date(n);s.setDate(s.getDate()-(s.getDay()+6)%7+7*o);e=new Date(s);e.setDate(e.getDate()+7);const z=new Date(e);z.setDate(z.getDate()-1);l=o==0?'هذا الأسبوع':s.toLocaleDateString(LOC,{day:'numeric',month:'short'})+' – '+z.toLocaleDateString(LOC,{day:'numeric',month:'short'})}
 else if(FX.per=='y'){s=new Date(n.getFullYear()+o,0,1);e=new Date(n.getFullYear()+o+1,0,1);l=String(s.getFullYear())}
 else if(FX.per=='a')return{s:'0000',e:'9999',l:'كل الوقت'};
 else{s=new Date(n.getFullYear(),n.getMonth()+o,1);e=new Date(n.getFullYear(),n.getMonth()+o+1,1);l=s.toLocaleDateString(LOC,{month:'long',year:'numeric'})}
 return{s:iso(s),e:iso(e),l}}
const catOf=(type,n)=>(type=='inc'?S.fx.ic:S.fx.ec).find(c=>c.n==n)||{i:'•',n};
const cCol=n=>{const i=S.fx.ec.findIndex(c=>c.n==n);return CC[(i<0?S.fx.ec.length:i)%CC.length]};
function fxR(){if(!$('p7'))return;if(!FX.acc||!S.fx.accs.some(a=>a.id==FX.acc))FX.acc=(S.fx.accs[1]||S.fx.accs[0]).id;const A=acc(FX.acc),R=prange();
 $('fxAcc').innerHTML=S.fx.accs.map(a=>`<button class="${a.id==FX.acc?'on':''}" onclick="FX.acc='${a.id}';fxR()"><span>${esc(a.n)}</span><b>${nf(accBal(a.id))} <small>${esc(a.c)}</small></b></button>`).join('');
 $('fxPer').innerHTML=[['d','يوم'],['w','أسبوع'],['m','شهر'],['y','سنة'],['a','الكل']].map(([k,v])=>`<button class="chip ${FX.per==k?'on':''}" onclick="FX.per='${k}';FX.off=0;fxR()">${v}</button>`).join('');
 $('fxLbl').textContent=R.l;$('fxNav').style.visibility=FX.per=='a'?'hidden':'visible';
 const L=S.fx.tx.filter(t=>(t.acc==FX.acc||t.to==FX.acc)&&t.d>=R.s&&t.d<R.e);let inc=0,exp=0;const byC={};
 L.forEach(t=>{if(t.type=='xfer')return;if(t.type=='inc')inc+=t.a;else{exp+=t.a;byC[t.cat]=(byC[t.cat]||0)+t.a}});
 // donut of expenses by category with the category buttons around it
 const r=40,C=2*Math.PI*r;let o=0;const parts=Object.entries(byC).sort((a,b)=>b[1]-a[1]);
 const dn=`<svg viewBox="0 0 100 100" class="fxd"><circle cx="50" cy="50" r="${r}" fill="none" stroke-width="11" style="stroke:var(--soft)"/>`+parts.map(([n,v])=>{const d=exp?v/exp*C:0,s=`<circle cx="50" cy="50" r="${r}" fill="none" stroke-width="11" stroke="${cCol(n)}" stroke-dasharray="${Math.max(0,d-.6)} ${C-d+.6}" stroke-dashoffset="${-o}"/>`;o+=d;return s}).join('')+'</svg>';
 const cats=S.fx.ec.slice(0,12),N=cats.length;
 $('fxRing').innerHTML=dn+`<div class="fxc"><small>الدخل</small><b style="color:var(--pos)">${nf(inc)}</b><small>المصروف</small><b style="color:var(--neg)">${nf(exp)}</b><small>${esc(A.c)}</small></div>`+cats.map((c,i)=>{const a=(i/N)*2*Math.PI-Math.PI/2,x=50+45*Math.cos(a),y=50+45*Math.sin(a),v=byC[c.n];return `<button class="fxi" style="left:${x}%;top:${y}%;--cc:${cCol(c.n)}" onclick="txOpen('exp',S.fx.ec[${i}].n)" title="${esc(c.n)}${v?' · '+nf(v):''}"><span>${c.i}</span>${v?`<i>${sh(v)}</i>`:''}</button>`}).join('');
 const bal=accBal(FX.acc);$('fxBal').innerHTML=`<span>الرصيد</span><b style="color:${bal<0?'var(--neg)':'inherit'}">${nf(bal)} ${esc(A.c)}</b>`;
 // list
 $('fxSeg').innerHTML=`<button class="${FX.list=='cat'?'on':''}" onclick="FX.list='cat';fxR()">حسب الفئة</button><button class="${FX.list=='tx'?'on':''}" onclick="FX.list='tx';fxR()">كل العمليات</button>`;
 if(FX.list=='cat'){const ic={};L.forEach(t=>{if(t.type=='inc')ic[t.cat]=(ic[t.cat]||0)+t.a});
  $('fxList').innerHTML=(parts.length||Object.keys(ic).length)?parts.map(([n,v])=>`<div class="fxr"><span class="fxb" style="--cc:${cCol(n)}">${catOf('exp',n).i}</span><span class="tx">${esc(n)}<small>${Math.round(v/exp*100)}% من المصروف</small></span><b style="color:var(--neg)">−${nf(v)}</b></div>`).join('')+Object.entries(ic).map(([n,v])=>`<div class="fxr"><span class="fxb" style="--cc:var(--pos)">${catOf('inc',n).i}</span><span class="tx">${esc(n)}<small>دخل</small></span><b style="color:var(--pos)">+${nf(v)}</b></div>`).join(''):'<div class="empty">لا عمليات في هذه الفترة. اضغط على فئة أو على زر − أو + للتسجيل.</div>'}
 else{const g={};[...L].sort((a,b)=>b.d.localeCompare(a.d)||b.id-a.id).forEach(t=>(g[t.d]=g[t.d]||[]).push(t));
  $('fxList').innerHTML=Object.entries(g).map(([d,ts])=>`<div class="gh" style="padding:12px 2px 4px">${D0(d).toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'long'})}</div>`+ts.map(t=>{const x=t.type=='xfer',inn=x?t.to==FX.acc:t.type=='inc',c=x?{i:'⇄',n:'تحويل'}:catOf(t.type,t.cat),v=x&&inn?(num(t.a2)||t.a):t.a;
   return `<button class="fxr" onclick="txOpen('${t.type}','',${t.id})"><span class="fxb" style="--cc:${x?'var(--mut)':t.type=='inc'?'var(--pos)':cCol(t.cat)}">${c.i}</span><span class="tx">${esc(c.n)}${t.note?' · '+esc(t.note):''}<small>${x?(inn?'من '+esc(acc(t.acc).n):'إلى '+esc(acc(t.to).n)):''}</small></span><b style="color:${inn?'var(--pos)':'var(--neg)'}">${inn?'+':'−'}${nf(v)}</b></button>`}).join('')).join('')||'<div class="empty">لا عمليات في هذه الفترة.</div>'}}
const fxMv=d=>{FX.off+=d;fxR()};

/* add / edit sheet with a calculator keypad, like a quick receipt */
function txOpen(type,cat,id){const t=id?S.fx.tx.find(x=>x.id==id):null;
 TXS=t?{...t,amt:String(t.a),a2:t.a2?String(t.a2):''}:{type,acc:FX.acc,cat:cat||'',amt:'',note:'',d:iso(new Date()),to:(S.fx.accs.find(a=>a.id!=FX.acc)||{}).id,a2:''};
 txR();$('mShd').classList.add('on')}
function txR(){if(TXS.type=='xfer'&&(!TXS.to||TXS.to==TXS.acc))TXS.to=(S.fx.accs.find(a=>a.id!=TXS.acc)||{}).id;if(!TXS.cat&&TXS.type!='xfer')TXS.cat=(TXS.type=='inc'?S.fx.ic:S.fx.ec)[0].n;const T=TXS,A=acc(T.acc),x=T.type=='xfer',cl=T.type=='inc'?'var(--pos)':x?'var(--ink)':'var(--neg)',cs=T.type=='inc'?S.fx.ic:S.fx.ec;
 $('mSh').innerHTML=`<div class="seg">${[['exp','مصروف'],['inc','دخل'],['xfer','تحويل']].map(([k,v])=>`<button class="${T.type==k?'on':''}" onclick="TXS.type='${k}';TXS.cat='';txR()">${v}</button>`).join('')}</div>
 <div class="kpv" style="color:${cl}"><small>${x?'من '+esc(A.n):esc(A.n)}</small><b dir="ltr">${T.amt||'0'}</b><span>${esc(A.c)}</span></div>
 ${x?`<div class="g2"><label>إلى<select onchange="TXS.to=this.value;txR()">${S.fx.accs.filter(a=>a.id!=T.acc).map(a=>`<option value="${a.id}" ${a.id==T.to?'selected':''}>${esc(a.n)} (${esc(a.c)})</option>`).join('')}</select></label><label>المبلغ المستلَم (${esc(acc(T.to).c)})<input type="number" inputmode="decimal" value="${esc(T.a2)}" placeholder="${S.fx.rate&&T.amt?nf(num(T.amt)*S.fx.rate,0):'نفس المبلغ'}" oninput="TXS.a2=this.value"></label></div>${S.fx.rate?`<div class="sub">آخر سعر صرف: 1 ${esc(A.c)} = ${nf(S.fx.rate)} ${esc(acc(T.to).c)}</div>`:''}`
 :`<div class="kc">${cs.map((c,i)=>`<button class="${c.n==T.cat?'on':''}" style="--cc:${T.type=='inc'?'var(--pos)':cCol(c.n)}" onclick="TXS.cat=S.fx.${T.type=='inc'?'ic':'ec'}[${i}].n;txR()"><span>${c.i}</span>${esc(c.n)}</button>`).join('')}</div>`}
 <div class="g2" style="margin-top:8px"><input id="txN" placeholder="ملاحظة (اختياري)" value="${esc(T.note)}" oninput="TXS.note=this.value"><input type="date" value="${T.d}" onchange="TXS.d=this.value"></div>
 <div class="kp">${['7','8','9','⌫','4','5','6','C','1','2','3','.','00','0'].map(k=>`<button onclick="kp('${k}')">${k}</button>`).join('')}<button class="ok" style="background:${cl}" onclick="txSave()">✓</button></div>
 ${T.id?`<button class="x" style="color:var(--red);width:100%;margin-top:6px" onclick="txDel(${T.id})">حذف العملية</button>`:''}`}
function kp(k){let v=TXS.amt;if(k=='⌫')v=v.slice(0,-1);else if(k=='C')v='';else if(k=='.'){if(!v.includes('.'))v=(v||'0')+'.'}else if(v.replace('.','').length<12)v=(v=='0'?'':v)+k;TXS.amt=v;const b=document.querySelector('.kpv b');if(b)b.textContent=v||'0'}
function txSave(){const T=TXS,a=num(T.amt);if(a<=0)return toast('أدخل المبلغ');
 const r={id:T.id||Date.now(),d:T.d||iso(new Date()),acc:T.acc,type:T.type,a,cat:T.type=='xfer'?'':T.cat,note:(T.note||'').trim()};
 if(T.type=='xfer'){if(!T.to||T.to==T.acc)return toast('اختر محفظة أخرى');r.to=T.to;let a2=num(T.a2);if(!a2&&S.fx.rate&&acc(T.to).c!=acc(T.acc).c)a2=a*S.fx.rate;r.a2=a2||a;if(acc(T.to).c!=acc(T.acc).c&&r.a2!=a)S.fx.rate=r.a2/a}
 const i=S.fx.tx.findIndex(x=>x.id==r.id);if(i>=0)S.fx.tx[i]=r;else S.fx.tx.push(r);save();shClose();fxR();toast(T.id?'تم التعديل':T.type=='inc'?'سُجل الدخل':T.type=='xfer'?'تم التحويل':'سُجل المصروف')}
function txDel(id){if(!confirm('حذف هذه العملية؟'))return;S.fx.tx=S.fx.tx.filter(x=>x.id!=id);save();shClose();fxR()}
// settings helpers: categories as "emoji name" lines
const catTxt=k=>S.fx[k].map(c=>c.i+' '+c.n).join('\n');
function catSet(k,v){const a=v.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const m=l.match(/^(\S+)\s+(.+)$/);return m&&!/[؀-ۿa-z0-9]/i.test(m[1])?{i:m[1],n:m[2].trim()}:{i:'•',n:l}});if(a.length){S.fx[k]=a;save()}}
function accSet(id,f,v){const a=S.fx.accs.find(x=>x.id==id);if(!a)return;v=v.trim();if(!v)return;a[f]=v;save()}

/* dashboard: today's next tasks */
function dashTasks(){const el=$('dTk');if(!el)return;const k=iso(new Date()),L=(S.tasks[k]||[]),open=L.filter(t=>!t.done).sort((a,b)=>(a.s?tm(a.s):1e4)-(b.s?tm(b.s):1e4)),dn=L.length-open.length;
 el.innerHTML=`<div class="row sp"><h2 style="margin:0">مهام اليوم</h2><span class="sub">${L.length?dn+' من '+L.length+' منجزة':''}</span></div>`+(L.length?`<div class="bar"><div style="width:${dn/L.length*100}%"></div></div>`:'')
 +(open.slice(0,3).map(t=>`<div class="tk"><button class="ck" onclick="tt('${k}','${t.id}','done');dashTasks()" aria-label="تم">${IC}</button><span class="tx">${esc(t.t)}<small>${t.s?t.s+' – '+t.e:'غير مجدولة'}</small></span><button class="x ib" aria-label="ابدأ المؤقت" onclick="sw('${k}','${t.id}')"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></button></div>`).join('')
 ||`<div class="sub" style="padding:8px 0">${L.length?'أنجزت كل مهام اليوم 👏':'لا مهام لليوم بعد.'}</div>`)
 +`<button class="btn g" style="width:100%;margin-top:10px" onclick="td=new Date();go(3)">${L.length?'كل مهام اليوم':'خطط ليومك'}</button>`}

/* dashboard: this month's focus tasks */
function dashMt(){const el=$('dMt');if(!el)return;const m=iso(new Date()).slice(0,7),L=S.mt[m]||[],dn=L.filter(x=>x.done).length;
 el.innerHTML=`<div class="row sp"><h2 style="margin:0">تركيز هذا الشهر</h2><span class="sub">${L.length?dn+' من '+L.length+' منجزة':''}</span></div>`
 +(L.length?L.slice(0,3).map(x=>`<div class="tk ${x.done?'d':''}"><span class="tx" style="font-weight:600">${x.done?'✓ ':''}${esc(x.t)}</span></div>`).join(''):'<div class="sub" style="padding:8px 0">حدد مهمة أو مهمتين تركز عليهما هذا الشهر.</div>')
 +`<div class="row" style="margin-top:10px"><button class="btn g" onclick="mtM=iso(new Date()).slice(0,7);go(6)">مهام الشهر</button><button class="btn g" onclick="go(2)">هيكل المهام</button></div>`}
