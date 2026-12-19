import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import type {RenewalPlan} from './core';
import {entry,readRepoFile} from '../repository';
/** Explicit write only. Validate the exact source bytes and use atomic replacement. */
export function applyRenewal(root:string,plan:RenewalPlan):void{
  if(entry(root,plan.file)!=='file'||readRepoFile(root,plan.file)!==plan.before)
    throw new Error(`Refusing renewal: ${plan.file} changed or is not a regular repository file.`);
  const target=path.join(root,plan.file);
  const mode=fs.lstatSync(target).mode&0o777;
  const temp=path.join(path.dirname(target),'.context-expiry-'+randomUUID()+'.tmp');
  try{
    fs.writeFileSync(temp,plan.after,{encoding:'utf8',flag:'wx',mode});
    fs.chmodSync(temp,mode);
    if(readRepoFile(root,plan.file)!==plan.before)throw new Error(`Refusing renewal: ${plan.file} changed during preview.`);
    fs.renameSync(temp,target);
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
}
