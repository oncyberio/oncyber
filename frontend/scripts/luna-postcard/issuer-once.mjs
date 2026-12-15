// One preview build only. Both POSTs have independent deterministic
// idempotency keys. No user lookup, account linking or signing.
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
async function run(){
    const {PRIVY_APP_ID:app,PRIVY_APP_SECRET:secret}=process.env;
    check(app && secret && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="dev-commerce");
    async function request(path,body){
        status=0;
        const headers={"privy-app-id":app,Authorization:"Basic "+Buffer.from(app+":"+secret).toString("base64")};
        if(body){
            headers["content-type"]="application/json";
            headers["privy-idempotency-key"]="luna87-"+target.toLowerCase()+"-"+path;
        }
        const res=await fetch("https://api.privy.io/v1/"+path,{method:body?"POST":"GET",headers,
            body:body && JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(12000)});
        status=res.status;check(res.ok);return res.json();
    }
    step="policy";
    const p=await request("policies",policy);
    check(id(p.id));
    console.log("Luna issuer policy",p.id);
    step="readback";
    const stored=await request("policies/"+p.id);check(stored.id===p.id);verify(stored);
    step="wallet";
    const w=await request("wallets",{chain_type:"ethereum",policy_ids:[p.id],external_id:"luna87-"+target.toLowerCase(),display_name:"Luna 1987 Sepolia issuer"});
    check(id(w.id) && utils.isAddress(w.address));
    step="verify";
    const v=await request("wallets/"+w.id);
    check(v.id===w.id && v.address===w.address && v.chain_type==="ethereum" &&
          !v.archived_at && !v.exported_at && v.policy_ids.length===1 && v.policy_ids[0]===p.id &&
          !v.additional_signers?.length);
    console.log("Luna verified issuer",w.id,utils.getAddress(w.address));
}
try { await run(); } catch {console.log("Luna issuer stopped",step,status);}
