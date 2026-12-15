// One-time Sepolia deployment. No external invocation, wallet funding,
// mainnet operation, credential serialization or application endpoint.
import { utils } from "ethers";
const target = "0x376e66fBFcA22A6276240d26310d9aF8efb10bf0";
const domain = "ethereum_typed_data_domain";
const fields = [
    ["wallet","address"], ["recipient","address"], ["photo","bytes32"],
    ["uri","string"], ["score","uint32"], ["cans","uint16"],
    ["nonce","bytes32"], ["deadline","uint64"], ["priceWei","uint256"],
].map(([name,type])=>({name,type}));
const policy = {
    name:"Luna 1987 postcards Sepolia 376e66fB", version:"1.0", chain_type:"ethereum",
    rules:[{name:"Only bounded Sepolia postcards",method:"eth_signTypedData_v4",action:"ALLOW",conditions:[
        {field_source:domain,field:"chainId",operator:"eq",value:"11155111"},
        {field_source:domain,field:"verifyingContract",operator:"eq",value:target.toLowerCase()},
        {field_source:"ethereum_typed_data_message",typed_data:{primary_type:"Postcard",types:{Postcard:fields}},field:"priceWei",operator:"lte",value:"20000000000000000"}
    ]}]
};
function check(ok){if(!ok) throw Error();}
const id = s=>typeof s==="string" && /^[A-Za-z0-9_-]{12,48}$/.test(s);
let step="configuration", status=0;
function verify(p){
    check(id(p.id)&&p.version==="1.0" && p.chain_type==="ethereum" && p.rules.length===1);
    const r=p.rules[0];
    check(r.method==="eth_signTypedData_v4" && r.action==="ALLOW" && r.conditions.length===3);
    for(const c of policy.rules[0].conditions){
        const v=r.conditions.find(v=>v.field_source===c.field_source && v.field===c.field);
        check(v?.operator===c.operator && String(v.value).toLowerCase()===c.value);
        if(c.typed_data){
            const t=v.typed_data;
            check(t.primary_type==="Postcard" && Object.keys(t.types).length===1 && t.types.Postcard.length===fields.length);
            check(fields.every((f,i)=>t.types.Postcard[i].type===f.type && t.types.Postcard[i].name===f.name));
        }
    }
}

import {readFileSync} from "node:fs";
const issuer="0xf817DB052cAfFD5a9C2D5Df6ea8B88e34aC183f4";
const sender="0x422226357641B8Daf8FC23E2cc306c282e87817C";
const policyId="lt1ecfewtjablxklfsvpnryx";
const walletId="msjlgi2drvnqsq4fxj80lrst";
const chainId=11155111, nonce=49, gasLimit=16500000, maxFeePerGas=6000000, maxPriorityFeePerGas=1250000;
const runtime="0x87347af65db6efedac6b79ca64b9c3338bd2d29a33ae5bcab33d4bd2aecbef63";
async function run(){
    const env=process.env;
    check(env.VERCEL_ENV==="preview" && env.VERCEL_GIT_COMMIT_REF==="dev-commerce" && env.VERCEL==="1" &&
      env.VERCEL_GIT_REPO_OWNER==="oncyberio" && env.VERCEL_GIT_REPO_SLUG==="oncyber" &&
      env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==="Deploy the approved zero-value Luna Sepolia contract once at nonce 49" &&
      Date.now()<Date.parse("2026-12-15T21:22:00Z"));
    const {PRIVY_APP_ID:app,PRIVY_APP_SECRET:secret}=env;
    check(app&&secret);
    async function get(path){
        const res=await fetch("https://api.privy.io/v1/"+path,{headers:{"privy-app-id":app,Authorization:"Basic "+Buffer.from(app+":"+secret).toString("base64")},
            redirect:"error",signal:AbortSignal.timeout(10000)});
        status=res.status;check(res.ok);return res.json();
    }
    step="policy"; const p=await get("policies/"+policyId);check(p.id===policyId);verify(p);
    step="issuer"; const w=await get("wallets/"+walletId);
    check(w.id===walletId && utils.getAddress(w.address)===issuer && w.chain_type==="ethereum" &&
          !w.archived_at && !w.exported_at && w.policy_ids.length===1 && w.policy_ids[0]===p.id && !w.additional_signers?.length);
    step="bytecode";
    const data=readFileSync(new URL("approved-init.hex",import.meta.url),"utf8").trim();
    check(utils.keccak256(data)==="0xa2ab991ffe787ef7a1006d0a07cfc3ee2971b8641437a6a8bf4fc77e8bd324c4" &&
          data.endsWith(issuer.slice(2).toLowerCase()) && utils.getContractAddress({from:sender,nonce})===target);
    check(BigInt(gasLimit)*BigInt(maxFeePerGas)<=100000000000000n);
    async function rpc(method,params=[]){
        status=0;
        const res=await fetch("https://ethereum-sepolia-rpc.publicnode.com",{headers:{"content-type":"application/json"},method:"POST",
            body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",signal:AbortSignal.timeout(12000)});
        status=res.status;check(res.ok);const response=await res.json();
        if(Number.isInteger(response.error?.code)) console.log("Luna Sepolia error",response.error.code);
        check(response.id===1 && !response.error && response.result!=null);
        return response.result;
    }
    step="network";
    check(Number(await rpc("eth_chainId"))===chainId);
    check((await rpc("eth_getBlockByNumber",["0x0",false])).hash==="0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9");
    step="account";
    check(await rpc("eth_getCode",[target,"latest"])==="0x");
    check(await rpc("eth_getCode",[sender,"latest"])==="0x");
    check(BigInt(await rpc("eth_getBalance",[sender,"latest"]))>=BigInt(gasLimit)*BigInt(maxFeePerGas));
    step="estimate";
    const hex=utils.hexValue;
    const init={data,from:sender,value:"0x0",nonce:hex(nonce),gas:hex(gasLimit),maxFeePerGas:hex(maxFeePerGas),maxPriorityFeePerGas:hex(maxPriorityFeePerGas)};
    const estimated=Number(await rpc("eth_estimateGas",[init]));
    check(estimated>0 && estimated<=gasLimit && Number(await rpc("eth_gasPrice"))<maxFeePerGas);
    step="simulate";
    check(utils.keccak256(await rpc("eth_call",[init,"pending"]))===runtime);
    step="nonce";
    for(const block of ["latest","pending"])check(Number(await rpc("eth_getTransactionCount",[sender,block]))===nonce);
    step="sender";
    const tx={type:2,chainId,nonce,value:0,data,gasLimit,maxFeePerGas,maxPriorityFeePerGas};
    const key=env.GOERLI_MANAGER_PRIVATE_KEY?.trim();
    check(key&&/^(0x)?[a-fA-F0-9]{64}$/.test(key));
    const signer=new utils.SigningKey("0x"+key.replace(/^0x/i,""));
    check(utils.computeAddress(signer.publicKey)===sender);
    step="sign";
    const raw=utils.serializeTransaction(tx,signer.signDigest(utils.keccak256(utils.serializeTransaction(tx))));
    const signed=utils.parseTransaction(raw);
    check(signed.from===sender && !signed.to && signed.chainId===11155111 && signed.value.isZero() &&
        signed.nonce===49 && signed.data===data && signed.maxFeePerGas.mul(signed.gasLimit).lte("100000000000000"));
    step="send";
    const hash=utils.keccak256(raw);
    check(await rpc("eth_sendRawTransaction",[raw])===hash);
    console.log("Luna Sepolia tx",hash);
}
try { await run(); } catch {console.log("Luna Sepolia stopped",step,status);}
