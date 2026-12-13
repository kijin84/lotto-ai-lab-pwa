const $ = id => document.getElementById(id);
let draws = [];

function parseCSV(text){
  const lines = text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  if(lines.length < 2) throw new Error("CSV에 데이터 행이 없습니다.");
  const headers = lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,""));
  const required = ["회차","번호1","번호2","번호3","번호4","번호5","번호6"];
  const idx = Object.fromEntries(required.map(k=>[k,headers.indexOf(k)]));
  if(required.some(k=>idx[k] < 0)) throw new Error("필수 열이 없습니다. 회차, 번호1~번호6 열을 확인하세요.");
  const rows = lines.slice(1).filter(Boolean).map(line=>{
    const c = line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
    const round = Number(c[idx["회차"]]);
    const nums = [1,2,3,4,5,6].map(i=>Number(c[idx[`번호${i}`]]));
    return {round,nums};
  });
  rows.sort((a,b)=>a.round-b.round);
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(!Number.isInteger(r.round)||!r.nums.every(n=>Number.isInteger(n)&&n>=1&&n<=45)||new Set(r.nums).size!==6) throw new Error(`${r.round}회 데이터의 번호가 잘못됐습니다.`);
    if(i && r.round!==rows[i-1].round+1) throw new Error("회차 누락 또는 중복이 있습니다.");
  }
  return rows;
}
function frequency(rows){
  const counts=Array(45).fill(0);
  rows.forEach(r=>r.nums.forEach(n=>counts[n-1]++));
  return counts;
}
function topLabel(counts){
  const max=Math.max(...counts);
  return counts.map((v,i)=>v===max?i+1:null).filter(Boolean).join(", ") + ` (${max}회)`;
}
function render(){
  $("roundCount").textContent=draws.length.toLocaleString("ko-KR");
  $("dataStatus").textContent=draws.length?`1~${draws.at(-1).round}회 등록`:"데이터 없음";
  $("dataStatus").className="badge "+(draws.length?"good":"pending");
  $("clearData").disabled=!draws.length;
  if(!draws.length){$("dataInfo").textContent="아직 데이터가 등록되지 않았습니다.";return;}
  $("dataInfo").textContent=`총 ${draws.length}회 · ${draws[0].round}~${draws.at(-1).round}회 · 마지막 번호 ${draws.at(-1).nums.join(", ")}`;
  const all=frequency(draws), f30=frequency(draws.slice(-30)), f100=frequency(draws.slice(-100));
  $("topOverall").textContent=topLabel(all);
  $("top30").textContent=topLabel(f30);
  $("top100").textContent=topLabel(f100);
  const ranked=all.map((v,i)=>({n:i+1,v})).sort((a,b)=>b.v-a.v||a.n-b.n);
  $("frequencyList").innerHTML=ranked.map(x=>`<div class="freq-item"><b>${x.n}</b><span>${x.v}회</span></div>`).join("");
}
async function loadStored(){
  try{const raw=localStorage.getItem("lotto_ai_lab_draws");if(raw)draws=JSON.parse(raw);render();}catch(e){$("dataInfo").textContent="저장 데이터를 읽지 못했습니다: "+e.message;}
}
$("csvFile").addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const parsed=parseCSV(await file.text());
    draws=parsed;
    localStorage.setItem("lotto_ai_lab_draws",JSON.stringify(draws));
    render();
    $("trainingStatus").textContent="데이터를 정상적으로 가져왔습니다. 실제 AI 엔진 연결은 다음 개발 단계입니다.";
  }catch(err){$("dataInfo").textContent="가져오기 실패: "+err.message;}
  e.target.value="";
});
$("clearData").addEventListener("click",()=>{
  if(confirm("이 기기에 저장된 로또 데이터가 삭제됩니다. 계속할까요?")){
    localStorage.removeItem("lotto_ai_lab_draws");draws=[];render();
  }
});
$("manualTrain").addEventListener("click",()=>{$("trainingStatus").textContent="AI 엔진이 아직 연결되지 않았습니다.";});
$("makePick").addEventListener("click",()=>{$("trainingStatus").textContent="AI 엔진 연결 후 추천 기능을 활성화합니다.";});
if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));}
loadStored();
