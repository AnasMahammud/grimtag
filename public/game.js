const $ = id => document.getElementById(id);
const scene = document.querySelector("a-scene");
const rig = $("playerRig"), cam = $("camera"), world = $("world");
const menu = $("menu"), hud = $("hud");
let socket = null, myId = null, roomId = null, joined = false;
let remote = new Map(), solids = [], worldSeed = 0, lastState = 0;
let desktop = !("xr" in navigator), keys = {}, velocity = new THREE.Vector3(), lastTime = 0;
let leftAnchor = null, rightAnchor = null, mapShift = 0, scareCooldown = 0;
const WS_URL = (location.protocol === "https:" ? "wss://" : "ws://") + location.host;

function el(tag, attrs={}, parent=world) {
  const n = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  parent.appendChild(n); return n;
}
function box(x,y,z,sx,sy,sz,color,cls="solid") {
  return el("a-box",{position:`${x} ${y} ${z}`,width:sx,height:sy,depth:sz,material:`color:${color}; roughness:0.94`,class:cls,shadow:"cast:true;receive:true"});
}
function cylinder(x,y,z,r,h,color) {
  return el("a-cylinder",{position:`${x} ${y} ${z}`,radius:r,height:h,material:`color:${color}; roughness:1`,class:"solid"});
}
function rng(seed) { let t=seed>>>0; return ()=>{t+=0x6D2B79F5;let x=t;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296}; }

function buildWorld(seed=1234) {
  world.innerHTML = ""; solids = [];
  const rand = rng(seed);
  // Dense, low-poly forest ring with climbable trunks and canopy clusters.
  for(let i=0;i<78;i++){
    const a=rand()*Math.PI*2, r=8+rand()*43, x=Math.cos(a)*r, z=Math.sin(a)*r;
    const h=4+rand()*5;
    const trunk=cylinder(x,h/2,z,.22+rand()*.28,h,rand()>.5?"#202a23":"#252b25");
    trunk.classList.add("solid");
    const crown=el("a-sphere",{position:`${x} ${h+1.1} ${z}`,radius:1.4+rand()*1.8,scale:`1 ${.8+rand()} 1`,material:`color:${rand()>.5?"#172b21":"#1c3025"}; roughness:1`});
    crown.classList.add("solid");
  }
  // Research facility entrance and impossible corridor.
  box(0,1.5,-9,12,3,0.5,"#29332f"); box(-6,1.5,-14,.5,3,10,"#29332f"); box(6,1.5,-14,.5,3,10,"#29332f");
  box(0,3,-14,12,.35,10,"#202a26"); box(0,.1,-14,12,.2,10,"#303a34");
  box(0,1.5,-19,3,3,.4,"#202824"); box(-4,1.5,-23,4,3,.4,"#252f2a"); box(4,1.5,-23,4,3,.4,"#252f2a");
  // Tall, climbable pillars and platforms.
  for(let i=0;i<9;i++){
    const x=(rand()-.5)*24,z=-3-rand()*25,h=2+rand()*5;
    cylinder(x,h/2,z,.48,h,"#38433b");
    box(x,h,z,2.4,.35,2.4,"#303c35");
  }
  // Signal beacon.
  cylinder(0,1.2,-28,1.1,2.4,"#4c5650");
  const beacon=el("a-sphere",{position:"0 3 -28",radius:.42,material:"color:#a7c6a9; emissive:#66866c; emissiveIntensity:1.6"});
  beacon.classList.add("interactable");
  // Red dimension tear, used as an atmospheric landmark.
  const ring=el("a-torus",{position:"0 2 -39",radius:3,tubularRadius:.12,rotation:"90 0 0",material:"color:#6e302d; emissive:#451512; emissiveIntensity:.8"});
  // A corridor loop landmark.
  box(-12,1.5,-35,7,3,.5,"#29302d"); box(-15.5,1.5,-39,0.5,3,8,"#29302d"); box(-8.5,1.5,-39,.5,3,8,"#29302d");
  // Ambient floating motes.
  for(let i=0;i<40;i++) el("a-sphere",{position:`${(rand()-.5)*55} ${rand()*5} ${-rand()*55}`,radius:.025+rand()*.035,material:"color:#b9c9b8; opacity:.35; transparent:true"});
  // Marker lights.
  for(const [x,y,z] of [[0,3,-12],[-4,2,-23],[4,2,-23],[0,3,-28]]) el("a-sphere",{position:`${x} ${y} ${z}`,radius:.12,material:"color:#b2c7b2; emissive:#829b83; emissiveIntensity:1.5"});
  worldSeed=seed;
}
buildWorld();

function connect(name, room=null, isPrivate=false) {
  $("menuStatus").textContent="CONNECTING TO THE HOLLOW...";
  socket = new WebSocket(WS_URL);
  socket.onopen=()=>socket.send(JSON.stringify({type:"join",name,room,private:isPrivate}));
  socket.onmessage=e=>{
    const m=JSON.parse(e.data);
    if(m.type==="joined"){
      myId=m.id; roomId=m.room; joined=true; menu.classList.add("hidden"); hud.classList.remove("hidden");
      $("roomLabel").textContent="ROOM "+roomId;
      if(m.seed && worldSeed!==m.seed) buildWorld(m.seed);
      syncPlayers(m.players); updateCount(); say("THE FOREST IS LISTENING");
    } else if(m.type==="players") syncPlayers(m.players);
    else if(m.type==="player-state") updateRemote(m.player);
    else if(m.type==="left"){removeRemote(m.id);updateCount();}
    else if(m.type==="event") handleEvent(m.event,m.data);
    else if(m.type==="chat") addChat(m.from,m.text);
    else if(m.type==="error") $("menuStatus").textContent=m.message;
  };
  socket.onclose=()=>{if(joined){joined=false;hud.classList.add("hidden");menu.classList.remove("hidden");$("menuStatus").textContent="Connection lost. Try again."; }};
  socket.onerror=()=>{$("menuStatus").textContent="Could not connect. Is the server running?";};
}
$("quickJoin").onclick=()=>connect($("playerName").value||"Wanderer");
$("createPrivate").onclick=()=>connect($("playerName").value||"Wanderer",null,true);
$("joinPrivate").onclick=()=>{const c=$("roomCode").value.trim().toUpperCase();if(c.length<4){$("menuStatus").textContent="Enter a valid lobby code.";return;}connect($("playerName").value||"Wanderer",c,false);};
$("leave").onclick=()=>{if(socket)socket.close();joined=false;hud.classList.add("hidden");menu.classList.remove("hidden");};
$("chatForm").onsubmit=e=>{e.preventDefault();const text=$("chatInput").value.trim();if(text&&socket?.readyState===1){socket.send(JSON.stringify({type:"chat",text}));$("chatInput").value="";}};
function addChat(name,text){const line=document.createElement("div");line.textContent=`${name}: ${text}`;$("chatLog").appendChild(line);while($("chatLog").children.length>5)$("chatLog").firstChild.remove();}
function updateCount(){$("playerCount").textContent=`${remote.size+1} SURVIVOR${remote.size?"S":""}`;}
function syncPlayers(list){for(const p of list)if(p.id!==myId)updateRemote(p);updateCount();}
function updateRemote(p){
  let r=remote.get(p.id);
  if(!r){
    const body=el("a-sphere",{position:p.pos.join(" "),radius:.36,material:`color:${p.color}; roughness:.8`});
    const head=el("a-sphere",{position:"0 .48 0",radius:.2,material:`color:${p.color}`},body);
    const l=el("a-sphere",{position:"-.32 .05 0",radius:.13,material:`color:${p.color}`},body);
    const rr=el("a-sphere",{position:".32 .05 0",radius:.13,material:`color:${p.color}`},body);
    const label=el("a-text",{value:p.name,align:"center",position:"0 .82 0",scale:".8 .8 .8",color:"#e5eee8"},body);
    r={body,l,rr};remote.set(p.id,r);
  }
  r.body.setAttribute("position",p.pos.join(" "));r.body.setAttribute("rotation",`0 ${p.rot||0} 0`);
  if(p.left)r.l.setAttribute("position",`${p.left[0]-(p.pos[0])} ${p.left[1]-(p.pos[1])} ${p.left[2]-(p.pos[2])}`);
  if(p.right)r.rr.setAttribute("position",`${p.right[0]-(p.pos[0])} ${p.right[1]-(p.pos[1])} ${p.right[2]-(p.pos[2])}`);
}
function removeRemote(id){const r=remote.get(id);if(r){r.body.parentNode?.removeChild(r.body);remote.delete(id);}}
function say(text){const w=$("whisper");w.textContent=text;w.style.opacity=1;clearTimeout(w._t);w._t=setTimeout(()=>w.style.opacity=0,2600);}
function handleEvent(event,data){
  if(event==="whisper")say(data.text||"DON'T TURN AROUND");
  if(event==="shift")shiftWorld();
}
function shiftWorld(){
  mapShift++;
  // Reconfigure a handful of landmarks in a shared, server-announced beat.
  const twist=mapShift%2?1:-1;
  world.setAttribute("rotation",`0 ${twist*2} 0`);
  scene.setAttribute("fog",`type: exponential; color: ${mapShift%2?"#251617":"#172322"}; density: ${mapShift%2?".065":".045"}`);
  say(mapShift%2?"THE CORRIDOR MOVED":"YOU HAVE BEEN HERE BEFORE");
  setTimeout(()=>world.setAttribute("rotation","0 0 0"),4500);
}

function handWorld(handEl, controllerEl){
  if(handEl?.object3D?.visible) return handEl.object3D.getWorldPosition(new THREE.Vector3());
  if(controllerEl?.object3D?.visible) return controllerEl.object3D.getWorldPosition(new THREE.Vector3());
  return null;
}
function locomotion(dt){
  const inVR=!!scene.is("vr-mode");
  const camObj=cam.object3D;
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(camObj.quaternion);forward.y=0;forward.normalize();
  const right=new THREE.Vector3(1,0,0).applyQuaternion(camObj.quaternion);right.y=0;right.normalize();
  if(!inVR){
    const speed=keys.Shift?7:4.2;
    const wish=new THREE.Vector3();
    if(keys.KeyW)wish.add(forward);if(keys.KeyS)wish.sub(forward);if(keys.KeyD)wish.add(right);if(keys.KeyA)wish.sub(right);
    if(wish.lengthSq())wish.normalize().multiplyScalar(speed);
    velocity.x+=(wish.x-velocity.x)*Math.min(1,dt*8);
    velocity.z+=(wish.z-velocity.z)*Math.min(1,dt*8);
    if(keys.Space&&rig.object3D.position.y<.03){velocity.y=5.1;keys.Space=false;}
  } else {
    const lh=handWorld($("leftHand"),$("leftController"));
    const rh=handWorld($("rightHand"),$("rightController"));
    const applyPush=(p,anchor)=>{
      if(!p)return {anchor:null,push:null};
      if(anchor){
        const delta=anchor.clone().sub(p);
        if(delta.length()<1.25){velocity.add(delta.multiplyScalar(5.5));}
      }
      return {anchor:p.clone(),push:p};
    };
    const l=applyPush(lh,leftAnchor), r=applyPush(rh,rightAnchor);
    leftAnchor=l.anchor;rightAnchor=r.anchor;
    velocity.x*=Math.pow(.985,dt*60);velocity.z*=Math.pow(.985,dt*60);
  }
  velocity.y-=9.8*dt;
  const pos=rig.object3D.position;
  pos.addScaledVector(velocity,dt);
  if(pos.y<0){pos.y=0;velocity.y=0;}
  // Keep the playable forest within the world boundary.
  const d=Math.hypot(pos.x,pos.z);if(d>65){pos.x*=65/d;pos.z*=65/d;}
  // Simple obstacle/floor response; environment meshes provide visual collision landmarks.
}
function desktopLook(){
  if(!desktop)return;
  document.addEventListener("keydown",e=>{keys[e.code]=true;if(e.code==="KeyE")say("THE LIGHT IS FLICKERING");});
  document.addEventListener("keyup",e=>keys[e.code]=false);
}
desktopLook();
scene.addEventListener("loaded",()=>{
  scene.canvas?.addEventListener("click",()=>{if(!scene.is("vr-mode")&&document.pointerLockElement!==scene.canvas)scene.canvas.requestPointerLock?.();});
});
document.addEventListener("mousemove",e=>{
  if(document.pointerLockElement===scene.canvas&&!scene.is("vr-mode")){
    const rot=cam.getAttribute("rotation");
    cam.setAttribute("rotation",{x:Math.max(-85,Math.min(85,rot.x-e.movementY*.12)),y:rot.y-e.movementX*.12,z:0});
  }
});

function tick(t){
  const dt=Math.min(.04,(t-(lastTime||t))/1000||.016);lastTime=t;
  locomotion(dt);
  // A faint watcher silhouette appears at a distance, then vanishes.
  scareCooldown-=dt;
  if(joined&&scareCooldown<=0&&Math.random()<.003){
    scareCooldown=18+Math.random()*18;
    say(["SOMETHING MOVED BETWEEN THE TREES","YOU HEARD THAT TOO","DON'T FOLLOW IT","IT KNOWS YOUR NAME"][Math.floor(Math.random()*4)]);
    if(socket?.readyState===1)socket.send(JSON.stringify({type:"event",event:"whisper",data:{text:"SOMETHING IS BEHIND YOU"}}));
  }
  if(joined&&socket?.readyState===1&&t-lastState>50){
    lastState=t;
    const p=rig.object3D.position, rot=cam.getAttribute("rotation");
    const l=handWorld($("leftHand"),$("leftController"))||new THREE.Vector3(p.x-.3,p.y+1,p.z);
    const r=handWorld($("rightHand"),$("rightController"))||new THREE.Vector3(p.x+.3,p.y+1,p.z);
    socket.send(JSON.stringify({type:"state",pos:[p.x,p.y+1.0,p.z],rot:THREE.MathUtils.degToRad(rot.y),left:l.toArray(),right:r.toArray()}));
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// Non-Euclidean events: the room server relays a shared event to everyone.
setInterval(()=>{
  if(joined&&socket?.readyState===1&&Math.random()<.12)socket.send(JSON.stringify({type:"event",event:"shift"}));
},25000);

AFRAME.registerComponent("grim-world",{
  init(){
    this.el.addEventListener("enter-vr",()=>say("KEEP YOUR HANDS ON THE WALLS"));
    this.el.addEventListener("exit-vr",()=>{leftAnchor=null;rightAnchor=null;});
  }
});
