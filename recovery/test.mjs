// Edgenet only. Run with Node 24 and @solana/web3.js 1.98.4.
import {generateKeyPairSync,sign,verify,createHash,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const cat=(...parts)=>Buffer.concat(parts)
const bytes=(...a)=>Buffer.from(a)
const sha=b=>createHash('sha256').update(b).digest()
const u32=n=>{const b=Buffer.alloc(4); b.writeUInt32LE(n); return b}
const system=Buffer.alloc(32)
const genesis='wnK3YuJPu95kQmNkCsSNZVphQBANPDxqXVrwBQndFWk'
function wallet(pq,PublicKey){
  const {privateKey,publicKey}=generateKeyPairSync(pq?'ml-dsa-44':'ed25519')
  const raw=publicKey.export({format:'der',type:'spki'}).subarray(pq?-1312:-32)
  let address=raw,bump=0
  if(pq){
    const seeds=[Buffer.from('typed-signer'),bytes(1),sha(raw)]
    if(PublicKey){
      const result=PublicKey.findProgramAddressSync(seeds,new PublicKey(system))
      address=result[0].toBuffer()
      bump=result[1]
    }else{
      // Offline fixture only. No curve check, never broadcast.
      bump=255
      address=sha(cat(...seeds,bytes(bump),system,Buffer.from('ProgramDerivedAddress')))
    }
  }
  return {address,check:(msg,entry)=>!pq?verify(null,msg,publicKey,entry.subarray(1)):verify(null,msg,{key:publicKey,context:address},entry.subarray(1314)),seal(message){
    const options=key=>pq?{key,context:address}:{key}
    const sig=sign(null,message,options(privateKey))
    assert(verify(null,message,options(publicKey),sig))
    if(pq) assert(!verify(null,message,publicKey,sig))
    const entry=pq?cat(bytes(1,bump),raw,sig):cat(bytes(0),sig)
    assert.equal(entry.length,pq?3734:65)
    return entry
  }}
}
async function rpc(method,...params){
  const response=await fetch('https://edgenet.solana.com',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
  if(!response.ok)throw Error(String(response.status))
  const {result,error}=await response.json()
  if(error)throw Error(JSON.stringify(error))
  return result
}
async function wait(check){
  for(let i=0;i<30;i++){
    if(await check())return
    await new Promise(resolve=>setTimeout(resolve,1000))
  }
  throw Error('Confirmation timeout. Inspect logged ids before retrying.')
}

const u64=n=>cat(u32(n),u32(0))
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const confirmed={commitment:'confirmed'}
function build(keys,write,read,ix,hash){
 const accounts=[...keys.map(k=>k.address),...write,...read]
 assert.equal(new Set(accounts.map(a=>a.toString('hex'))).size,accounts.length)
 const msg=cat(bytes(130,keys.length,0,read.length),u32(12),hash,bytes(ix.length,accounts.length),
   ...accounts,u32(400000),u32(524288),
   ...ix.map(([p,a,d])=>bytes(p,a.length,d.length,d.length>>8)),
   ...ix.map(([,a,d])=>cat(bytes(...a),d)))
 const start=performance.now()
 const entries=keys.map(k=>k.seal(msg))
 const signAndCheckMs=+(performance.now()-start).toFixed(2)
 const packet=cat(msg,...entries)
 assert(packet.length<=8192)
 return {packet,signAndCheckMs,check(wire){
   assert(wire.equals(packet))
   let i=msg.length
   keys.forEach((k,j)=>{const next=i+entries[j].length
     assert(k.check(wire.subarray(0,msg.length),wire.subarray(i,next)));i=next})
 }}
}

import {PublicKey} from '@solana/web3.js'
const pub=x=>new PublicKey(x).toBuffer()
const str=x=>new PublicKey(x).toBase58()
const program=pub(process.env.PROGRAM)
const old=wallet(false),next=wallet(true,PublicKey),recipient=wallet(false)
const vault=PublicKey.findProgramAddressSync([Buffer.from('continuity'),old.address],new PublicKey(program))[0].toBuffer()
const token=pub('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const mint=wallet(false),src=wallet(false),dst=wallet(false)
const info=async address=>(await rpc('getAccountInfo',str(address),{...confirmed,encoding:'base64'})).value
assert.equal(await rpc('getGenesisHash'),genesis)
assert((await info(program)).executable)
console.log('Public accounts',JSON.stringify({program:str(program),vault:str(vault),old:str(old.address),next:str(next.address),mint:str(mint.address),src:str(src.address),dst:str(dst.address)}))
const guardians=Array.from({length:3},()=>wallet(true,PublicKey))
const [a,b,c]=guardians, last=wallet(true,PublicKey)
const group=cat(...guardians.map(g=>g.address))
console.log('Guardians',guardians.map(g=>str(g.address)),'second replacement',str(last.address))
for(const k of [old,next,last,...guardians]){
 await rpc('requestAirdrop',str(k.address),100000000)
 await wait(async()=>((await info(k.address))?.lamports||0)>=100000000)
}
async function send(name,keys,write,read,ix,code){
 const hash=pub((await rpc('getLatestBlockhash',confirmed)).value.blockhash)
 const r=build(keys,write,read,ix,hash)
 const data=r.packet.toString('base64')
 const sim=(await rpc('simulateTransaction',data,{encoding:'base64',sigVerify:true,...confirmed})).value
 if(code){
  assert.deepEqual(sim.err,{InstructionError:[0,{Custom:code}]})
  console.log('EXPECTED REJECTION',name,code)
  return
 }
 assert.equal(sim.err,null,JSON.stringify([name,sim.err,sim.logs]))
 const id=await rpc('sendTransaction',data,{encoding:'base64',preflightCommitment:'confirmed'})
 console.log('Submitted',name,id)
 let tx
 await wait(async()=>tx=await rpc('getTransaction',id,{encoding:'base64',maxSupportedTransactionVersion:2,...confirmed}))
 assert.equal(tx.meta.err,null)
 r.check(Buffer.from(tx.transaction[0],'base64'))
 console.log('RECEIPT',JSON.stringify({name,id,slot:tx.slot,size:r.packet.length,cu:tx.meta.computeUnitsConsumed}))
 return {...tx.meta,slot:tx.slot}
}
const rent=n=>rpc('getMinimumBalanceForRentExemption',n)
const reserve=await rent(225)
await send('initialize',[old],[vault],[program,system],[[2,[1,0,3],cat(bytes(0),group)],[3,[0,1],cat(u32(2),u64(10000000))]])
const create=async(i,n)=>[4,[0,i],cat(u32(0),u64(await rent(n)),u64(n),token)]
await send('fund SPL',[old,mint,src,dst],[],[system,token],[
 await create(1,82),[5,[1],cat(bytes(20,0),old.address,bytes(0))],
 await create(2,165),[5,[2,1],cat(bytes(18),vault)],
 await create(3,165),[5,[3,1],cat(bytes(18),recipient.address)],
 [5,[1,2,0],cat(bytes(7),u64(100))],
 [5,[1,0],bytes(6,0,0)]
])
async function snapshot(label,signer,remaining,sol,units){
 const [v,x,y]=(await rpc('getMultipleAccounts',[vault,src.address,dst.address].map(str),{...confirmed,encoding:'base64'})).value
 const data=a=>Buffer.from(a.data[0],'base64')
 assert.equal(v.owner,str(program))
 assert(data(v).subarray(0,168).equals(cat(old.address,signer.address,u64(remaining),group)))
 assert.equal(v.lamports,reserve+sol)
 for(const [account,owner,amount] of [[x,vault,units],[y,recipient.address,100-units]]){
  assert.equal(account.owner,str(token))
  assert(data(account).subarray(0,64).equals(cat(mint.address,owner)))
  assert.equal(Number(data(account).readBigUInt64LE(64)),amount)
 }
 console.log('STATE',label,str(signer.address),remaining,sol,units)
}
const pay=async(k,n,code)=>{
 const m=await send('SOL '+n,[k],[vault,recipient.address],[program],[[3,[1,0,2],cat(bytes(2),u64(n))]],code)
 if(m)assert.equal(m.postBalances[2]-m.preBalances[2],n)
}
const spl=(k,code)=>send('SPL',[k],[vault,src.address,dst.address],[program,token],[[4,[1,0,2,3,5],bytes(3)]],code)
await snapshot('initial',old,3000000,10000000,100)
await pay(old,1000000)
await snapshot('before',old,2000000,9000000,100)

async function step(label,op,key,id,candidate,code){
 return send(label,[key],[vault],[program],[[2,[1,0],cat(bytes(op),u64(id),candidate.address)]],code)
}
async function until(slot){
 for(let n=0;n<100;n++){
  if(await rpc('getSlot',confirmed)>=slot)return
  await sleep(1200)
 }
 throw Error('Slot wait timeout')
}
async function cleared(id){
 const raw=Buffer.from((await info(vault)).data[0],'base64')
 assert.equal(Number(raw.readBigUInt64LE(168)),id)
 assert(raw.subarray(176).equals(Buffer.alloc(49)))
}
await step('non-guardian',4,last,1,next,4)
await step('request 1',4,a,1,next)
await step('one vote',7,next,1,next,10)
await step('duplicate',5,a,1,next,8)
await step('wrong candidate',5,b,1,last,6)
await step('quorum 1',5,b,1,next)
await step('non-owner cancel',6,c,1,next,1)
await step('owner cancels',6,old,1,next)
await cleared(1)
await step('cancelled',7,next,1,next,6)
await step('request 2',4,c,2,next)
await step('stale vote',5,b,1,next,6)
const expiry=await step('quorum 2',5,a,2,next)
await until(expiry.slot+121)
await step('expired',7,next,2,next,7)
await snapshot('unchanged after expiry',old,2000000,9000000,100)
async function recover(id,g1,g2,former,replacement,other,sol,remaining,units){
 await step('request '+id,4,g1,id,replacement)
 const q=await step('quorum '+id,5,g2,id,replacement)
 await step('early execution',7,replacement,id,replacement,11)
 await step('wrong executor',7,other,id,replacement,9)
 await until(q.slot+41)
 const done=await step('recover '+id,7,replacement,id,replacement)
 assert(done.slot-q.slot>=40 && done.slot-q.slot<120)
 await cleared(id)
 await snapshot('recovered '+id,replacement,remaining,sol,units)
 await step('already executed',7,replacement,id,replacement,6)
 await pay(former,1000000,1)
 await spl(former,1)
 await pay(replacement,remaining+1,2)
 await pay(replacement,1000000)
 await spl(replacement)
 await snapshot('spent '+id,replacement,remaining-1000000,sol-1000000,units-1)
}
await recover(3,a,b,old,next,last,9000000,2000000,100)
await recover(4,c,b,next,last,old,8000000,1000000,99)
await pay(last,1,2)
console.log('PASS: two recoveries, no outgoing signer on either path, retained budget and assets')
