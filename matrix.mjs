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
const pay=(p,to)=>[p,[1,to],cat(u32(2),u64(1000000))]
const memo=Buffer.from('Final Quantum Lab | TxV2')
if(!process.argv.includes('--live')){
 for(const types of [[false,true],[true,false],[true,true]]){
  const keys=types.map(v=>wallet(v))
  const r=build(keys,[randomBytes(32)],[system], [pay(3,2)],randomBytes(32))
  r.check(r.packet)
  assert.equal(r.packet.length,types.every(Boolean)?7664:3995)
 }
 console.log('Offline signature checks passed')
}else{
 assert.equal(await rpc('getGenesisHash'),genesis)
 const {PublicKey}=await import('@solana/web3.js')
 const pub=a=>new PublicKey(a).toBuffer()
 const a=wallet(true,PublicKey),b=wallet(true,PublicKey),ed=wallet(false)
 const dest=()=>wallet(false).address
 for(const k of [a,b,ed]){
  const addr=new PublicKey(k.address).toBase58()
  console.log('Airdrop',addr,await rpc('requestAirdrop',addr,100000000))
  await wait(async()=>(await rpc('getBalance',addr,confirmed)).value>=100000000)
 }
 async function run(name,keys,write,read,ix,validate){
  console.log('Starting',name)
  await sleep(1200)
  const hash=pub((await rpc('getLatestBlockhash',confirmed)).value.blockhash)
  const r=build(keys,write,read,ix,hash)
  const data=r.packet.toString('base64')
  const sim=await rpc('simulateTransaction',data,{encoding:'base64',sigVerify:true,...confirmed})
  if(sim.value.err)throw Error(JSON.stringify([sim.value.err,sim.value.logs]))
  const t=Date.now()
  const id=await rpc('sendTransaction',data,{encoding:'base64',preflightCommitment:'confirmed'})
  console.log('Submitted',name,id)
  let tx
  await wait(async()=>tx=await rpc('getTransaction',id,{encoding:'base64',maxSupportedTransactionVersion:2,...confirmed}))
  const observedMs=Date.now()-t
  assert.equal(tx.meta.err,null)
  r.check(Buffer.from(tx.transaction[0],'base64'))
  await validate(tx.meta)
  console.log('RESULT',JSON.stringify({name,id,slot:tx.slot,size:r.packet.length,fee:tx.meta.fee,cu:tx.meta.computeUnitsConsumed,signAndCheckMs:r.signAndCheckMs,observedMs}))
 }
 const paid=n=>m=>{
  assert.equal(m.preBalances[0]-m.postBalances[0],m.fee)
  assert.equal(m.preBalances[1]-m.postBalances[1],1000000*n)
  for(let i=2;i<n+2;i++)assert.equal(m.postBalances[i]-m.preBalances[i],1000000)
 }
 async function test(name,fn){
  try{await fn()}catch(e){console.error(name,e.message);process.exitCode=1}
 }
 for(const [name,keys] of [['Ed-PQ',[ed,a]],['PQ-Ed',[a,ed]]])
  await test(name,()=>run(name,keys,[dest()],[system],[pay(3,2)],paid(1)))
 await test('batch',()=>run('batch',[a,b],[dest(),dest()],[system],[pay(4,2),pay(4,3)],paid(2)))
 await test('memo',()=>run('memo',[a,b],[dest()],[system,pub('Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo')],[pay(3,2),[4,[],memo]],paid(1)))
 await test('SPL',async()=>{
  // Initialize two wrapped test SOL accounts. Only setup needs account keypairs.
  const token=pub('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
  const mint=pub('So11111111111111111111111111111111111111112')
  const x=wallet(false),y=wallet(false)
  const rent=await rpc('getMinimumBalanceForRentExemption',165)
  const setup=(i,owner,amount)=>[[3,[0,i],cat(u32(0),u64(rent+amount),u64(165),token)],[4,[i,5],cat(bytes(18),owner.address)]]
  const amounts=async()=>Promise.all([x,y].map(async k=>(await rpc('getTokenAccountBalance',new PublicKey(k.address).toBase58(),confirmed)).value.amount))
  await run('wrap',[ed,x,y],[],[system,token,mint],[...setup(1,b,2000000),...setup(2,a,0)],async()=>assert.deepEqual(await amounts(),['2000000','0']))
  await run('SPL',[a,b],[x.address,y.address],[token,mint],[[4,[2,5,3,1],cat(bytes(12),u64(1000000),bytes(9))]],async()=>assert.deepEqual(await amounts(),['1000000','1000000']))
 })
}
