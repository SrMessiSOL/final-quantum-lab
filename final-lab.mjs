// Final Quantum Lab | Node 24.11+ | Edgenet only
// Run: node final-lab.mjs
// Live: install @solana/web3.js@1.98.4 locally, then node final-lab.mjs --live
// Live requests test SOL for disposable accounts and submits one sponsored transfer.
// Reference: apfitzge/agave 4a6dd2f, blueshift-gg/solana-sdk 68650ae,
// github.com/hzpwe/edgenet-playground (wire layout). No production keys.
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
  return {address,check:(msg,entry)=>verify(null,msg,{key:publicKey,context:address},entry.subarray(1314)),seal(message){
    const options=key=>pq?{key,context:address}:{key}
    const sig=sign(null,message,options(privateKey))
    assert(verify(null,message,options(publicKey),sig))
    if(pq) assert(!verify(null,message,publicKey,sig))
    const entry=pq?cat(bytes(1,bump),raw,sig):cat(bytes(0),sig)
    assert.equal(entry.length,pq?3734:65)
    return entry
  }}
}
function transfer(signers,recipient,hash){
  // Last signer owns the funds. First pays fees. Both writable.
  const n=signers.length
  assert(n===1||n===2)
  const accounts=[...signers.map(s=>s.address),recipient,system]
  for(const a of [...accounts,hash])assert.equal(a.length,32)
  const msg=cat(bytes(130,n,0,1),u32(12),hash,bytes(1,accounts.length),
    ...accounts,u32(200000),u32(262144),bytes(n+1,2,12,0,n-1,n),
    u32(2),u32(1000000),u32(0))
  const packet=cat(msg,...signers.map(s=>s.seal(msg)))
  assert(packet.length<=8192)
  return packet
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
async function live(){
  assert.equal(await rpc('getGenesisHash'),genesis,'Unexpected cluster')
  const {PublicKey}=await import('@solana/web3.js')
  const pair=[wallet(true,PublicKey),wallet(true,PublicKey)]
  const recipient=wallet(false).address
  const balance=async a=>(await rpc('getBalance',new PublicKey(a).toBase58(),{commitment:'confirmed'})).value
  for(const {address} of pair){
    console.log('Faucet',await rpc('requestAirdrop',new PublicKey(address).toBase58(),100000000))
    await wait(async()=>await balance(address)>=100000000)
  }
  const {value}=await rpc('getLatestBlockhash',{commitment:'confirmed'})
  const packet=transfer(pair,recipient,new PublicKey(value.blockhash).toBuffer())
  const data=packet.toString('base64')
  const sim=await rpc('simulateTransaction',data,{encoding:'base64',sigVerify:true,commitment:'confirmed'})
  if(sim.value.err)throw Error(JSON.stringify(sim.value))
  console.log('Simulation CU',sim.value.unitsConsumed)
  const id=await rpc('sendTransaction',data,{encoding:'base64',preflightCommitment:'confirmed'})
  console.log('Submitted',id)
  let tx
  await wait(async()=>tx=await rpc('getTransaction',id,{encoding:'base64',commitment:'confirmed',maxSupportedTransactionVersion:2}))
  assert.equal(tx.meta.err,null)
  assert.equal(tx.transaction[0],data)
  const wire=Buffer.from(tx.transaction[0],'base64')
  assert.equal(wire.length,7664)
  pair.forEach((key,i)=>assert(key.check(wire.subarray(0,196),wire.subarray(196+3734*i,196+3734*(i+1)))))
  assert.equal(tx.meta.postBalances[2]-tx.meta.preBalances[2],1000000)
  console.log(JSON.stringify({id,slot:tx.slot,fee:tx.meta.fee,cu:tx.meta.computeUnitsConsumed,bytes:wire.length,verified:2,accounts:[...pair.map(k=>k.address),recipient].map(a=>new PublicKey(a).toBase58())}))
}
if(process.argv.includes('--live'))await live()
else{
  console.log('Offline only | placeholder bumps | no cluster validation')
  for(const [types,expected] of [[[false],229],[[true],3898],[[false,true],3995],[[true,false],3995],[[true,true],7664]]){
    const packet=transfer(types.map(p=>wallet(p)),randomBytes(32),randomBytes(32))
    assert.equal(packet.length,expected)
    console.log(types.map(p=>p?'ML-DSA-44':'Ed25519').join(' + '),packet.length,'bytes,',8192-packet.length,'free')
  }
  assert(3*3734>8192)
}


