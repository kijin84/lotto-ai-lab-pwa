const $ = id => document.getElementById(id);

let draws = [];
let connected = false;
let apiKey = "";
let serverUrl = "";

function parseCSV(text){
  const lines = text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  if(lines.length < 2) throw new Error("CSV에 데이터 행이 없습니다.");

  const headers = lines[0].split(",").map(x=>x.trim().replace(/^"|"$/g,""));
  const required = ["회차","번호1","번호2","번호3","번호4","번호5","번호6"];
  const idx = Object.fromEntries(required.map(k=>[k,headers.indexOf(k)]));

  if(required.some(k=>idx[k] < 0))
    throw new Error("필수 열이 없습니다. 회차, 번호1~번호6 열을 확인하세요.");

  const rows = lines.slice(1).filter(Boolean).map(line=>{
    const c = line.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
    const round = Number(c[idx["회차"]]);
    const nums = [1,2,3,4,5,6].map(i=>Number(c[idx[`번호${i}`]]));
    return {round,nums};
  });

  rows.sort((a,b)=>a.round-b.round);

  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(!Number.isInteger(r.round) ||
       !r.nums.every(n=>Number.isInteger(n)&&n>=1&&n<=45) ||
       new Set(r.nums).size!==6)
      throw new Error(`${r.round}회 데이터의 번호가 잘못됐습니다.`);

    if(i && r.round!==rows[i-1].round+1)
      throw new Error("회차 누락 또는 중복이 있습니다.");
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
  return counts.map((v,i)=>v===max?i+1:null)
    .filter(Boolean).join(", ")+` (${max}회)`;
}

function render(){
  $("roundCount").textContent=draws.length.toLocaleString("ko-KR");
  $("dataStatus").textContent=draws.length
    ? `1~${draws.at(-1).round}회 등록`
    : "데이터 없음";

  $("dataStatus").className="badge "+(draws.length?"good":"pending");
  $("clearData").disabled=!draws.length;

  if(!draws.length){
    $("dataInfo").textContent="아직 데이터가 등록되지 않았습니다.";
    return;
  }

  $("dataInfo").textContent=
    `총 ${draws.length}회 · ${draws[0].round}~${draws.at(-1).round}회 · 마지막 번호 ${draws.at(-1).nums.join(", ")}`;

  const all=frequency(draws);
  const f30=frequency(draws.slice(-30));
  const f100=frequency(draws.slice(-100));

  $("topOverall").textContent=topLabel(all);
  $("top30").textContent=topLabel(f30);
  $("top100").textContent=topLabel(f100);

  const ranked=all.map((v,i)=>({n:i+1,v}))
    .sort((a,b)=>b.v-a.v||a.n-b.n);

  $("frequencyList").innerHTML=ranked.map(x=>
    `<div class="freq-item"><b>${x.n}</b><span>${x.v}회</span></div>`
  ).join("");
}

function setConnection(ok,message){
  connected=ok;

  $("engineBadge").textContent=ok?"AI 서버 연결됨":"엔진 연결 대기";
  $("engineBadge").className="badge "+(ok?"good":"pending");

  $("connectionBadge").textContent=ok?"연결 성공":"연결 대기";
  $("connectionBadge").className="badge "+(ok?"good":"pending");

  $("modelStatus").textContent=ok?"준비 완료":"대기";
  $("manualTrain").disabled=!ok;
  $("makePick").disabled=!ok;

  if(message) $("trainingStatus").textContent=message;
}

async function connectServer(){
  const url=$("serverUrl").value.trim().replace(/\/+$/,"");
  const key=$("apiKey").value.trim();

  if(!url){
    $("trainingStatus").textContent="서버 주소를 입력하세요.";
    return;
  }

  if(!key){
    $("trainingStatus").textContent="API 인증키를 입력하세요.";
    return;
  }

  $("connectServer").disabled=true;
  $("trainingStatus").textContent="Dell AI 서버에 연결하고 있습니다...";

  try{
    const response=await fetch(url+"/health",{
      method:"GET",
      cache:"no-store"
    });

    if(!response.ok)
      throw new Error("서버 응답 오류: HTTP "+response.status);

    const data=await response.json();

    if(data.status!=="healthy")
      throw new Error("서버 상태가 정상적이지 않습니다.");

    serverUrl=url;
    apiKey=key;

    setConnection(true,
      "Dell AI 서버 연결 성공!\n"+
      "프로젝트: "+(data.project||"LOTTO AI LAB")+
      "\n모델 상태: "+JSON.stringify(data.models||{})+
      "\n인증 기능: "+(data.authentication_enabled?"활성화":"확인 필요")
    );

  }catch(error){
    apiKey="";
    serverUrl="";
    setConnection(false,"서버 연결 실패: "+error.message);
  }finally{
    $("connectServer").disabled=false;
  }
}

async function checkModel(){
  if(!connected) return;

  $("trainingStatus").textContent=
    "서버의 기존 RF·ET·HGB 모델 상태를 확인하고 있습니다...";

  try{
    const response=await fetch(serverUrl+"/health",{
      cache:"no-store"
    });

    if(!response.ok) throw new Error("서버 상태 확인 실패");

    const data=await response.json();

    $("trainingStatus").textContent=
      "모델 상태 확인 완료\n"+
      "RF: "+Boolean(data.models?.rf)+
      " / ET: "+Boolean(data.models?.et)+
      " / HGB: "+Boolean(data.models?.hgb)+
      "\n이 기능은 재학습이 아닌 기존 모델 상태 확인입니다.";

  }catch(error){
    setConnection(false,"모델 확인 실패: "+error.message);
  }
}

function saveRecommendation(data){
  const records=JSON.parse(
    localStorage.getItem("lotto_ai_lab_recommendations")||"[]"
  );

  records.unshift(data);
  localStorage.setItem(
    "lotto_ai_lab_recommendations",
    JSON.stringify(records.slice(0,50))
  );

  renderHistory();
}

function renderHistory(){
  const records=JSON.parse(
    localStorage.getItem("lotto_ai_lab_recommendations")||"[]"
  );

  if(!records.length){
    $("history").textContent="저장된 추천 기록이 없습니다.";
    return;
  }

  $("history").replaceChildren();

  records.forEach(record=>{
    const item=document.createElement("div");
    item.className="info-box";

    const date=document.createElement("strong");
    date.textContent=new Date(record.created_at).toLocaleString("ko-KR");

    const detail=document.createElement("p");
    detail.textContent=
      `${record.target_round}회차 추천: ${record.recommendation.join(", ")}`;

    item.append(date,detail);
    $("history").append(item);
  });
}

function showRecommendation(data){
  const box=$("recommendation");
  box.replaceChildren();
  box.classList.remove("hidden");

  const title=document.createElement("h3");
  title.textContent="LOTTO AI LAB 추천 결과";

  const round=document.createElement("p");
  round.className="result-round";
  round.textContent=`추천 대상: ${data.target_round}회차`;

  const balls=document.createElement("div");
  balls.className="balls";

  data.recommendation.forEach(number=>{
    const ball=document.createElement("span");
    ball.className="ball";
    ball.textContent=number;
    balls.append(ball);
  });

  const note=document.createElement("p");
  note.className="muted";
  note.textContent="모델의 계산 결과이며 당첨을 보장하지 않습니다.";

  box.append(title,round,balls,note);
}

async function makePick(){
  if(!connected || !apiKey){
    $("trainingStatus").textContent="먼저 AI 서버에 연결하세요.";
    return;
  }

  $("makePick").disabled=true;
  $("trainingStatus").textContent="RF·ET·HGB 앙상블 모델 추론 중...";

  try{
    const response=await fetch(serverUrl+"/recommend",{
      method:"GET",
      headers:{
        "X-API-Key":apiKey
      },
      cache:"no-store"
    });

    if(response.status===401){
      apiKey="";
      $("apiKey").value="";
      setConnection(false,"인증키가 올바르지 않습니다. 다시 입력하세요.");
      return;
    }

    if(!response.ok)
      throw new Error("추천 요청 실패: HTTP "+response.status);

    const data=await response.json();

    if(data.status!=="success" ||
       !Array.isArray(data.recommendation) ||
       data.recommendation.length!==6 ||
       !data.recommendation.every(n=>Number.isInteger(n)&&n>=1&&n<=45) ||
       new Set(data.recommendation).size!==6){
      throw new Error("서버 추천 결과 형식이 올바르지 않습니다.");
    }

    showRecommendation(data);

    saveRecommendation({
      created_at:new Date().toISOString(),
      target_round:data.target_round,
      recommendation:data.recommendation
    });

    $("trainingStatus").textContent=
      "AI 추천 생성 성공!\nDell 서버의 기존 모델이 계산한 결과입니다.";

  }catch(error){
    $("trainingStatus").textContent="추천 생성 실패: "+error.message;
  }finally{
    $("makePick").disabled=!connected;
  }
}

async function loadStored(){
  try{
    const raw=localStorage.getItem("lotto_ai_lab_draws");
    if(raw) draws=JSON.parse(raw);
    render();
    renderHistory();
  }catch(error){
    $("dataInfo").textContent="저장 데이터를 읽지 못했습니다: "+error.message;
  }
}

$("csvFile").addEventListener("change",async e=>{
  const file=e.target.files[0];
  if(!file)return;

  try{
    const parsed=parseCSV(await file.text());
    draws=parsed;

    localStorage.setItem(
      "lotto_ai_lab_draws",
      JSON.stringify(draws)
    );

    render();

    $("trainingStatus").textContent=
      "CSV 데이터 가져오기 성공. 서버 모델은 별도로 기존 학습 데이터로 추론합니다.";

  }catch(error){
    $("dataInfo").textContent="가져오기 실패: "+error.message;
  }

  e.target.value="";
});

$("clearData").addEventListener("click",()=>{
  if(confirm("이 기기에 저장된 로또 데이터가 삭제됩니다. 계속할까요?")){
    localStorage.removeItem("lotto_ai_lab_draws");
    draws=[];
    render();
  }
});

$("connectServer").addEventListener("click",connectServer);
$("manualTrain").addEventListener("click",checkModel);
$("makePick").addEventListener("click",makePick);

if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("./sw.js").catch(()=>{});
  });
}

loadStored();
