import {Bytes, doc, runTransaction, serverTimestamp} from 'firebase/firestore';
import {app, db} from './firebase';
import {ensureERPAccounts} from './erp-ledger';
import {erpNavigation} from './erp-navigation';
import {defaultKYCDocuments} from './auditx-crm';

export async function addRibbonExamples(date: string) {
  if (!['demo-auditx','nad-auditx-client-demo'].includes(app.options.projectId || '')) throw Error('Sample data requires a demo project.');
  const accounts = await ensureERPAccounts();
  const marker = doc(db,'CRM_Settings','sample-ribbons-v3');
  const clientId = 'sample-task-manager-v1-c0';
  return runTransaction(db, async tx => {
    if ((await tx.get(marker)).exists()) return false;
    const entries: {group:string; id:string; value:Record<string,unknown>}[] = [];
    const add = (group:string,id:string,value:Record<string,unknown>) => entries.push({group,id,value});
    const vendor = 'Sample office supplies', customer = 'Example Pearl Logistics';
    add('Users','sample-supplier',{userid:'sample-supplier',name:vendor,email:'supplier@example.invalid',type:'vendor',status:'Active',phone:'',createdAt:date});
    add('ERP_TransactionRules','sample-supplies',{name:'Sample office supplies',memo:'SAMPLE SUPPLIES',accountCode:'6000',active:true});
    add('ERP_PeriodLocks','sample-period',{name:'Sample closed period',periodStart:'2000-01-01',periodEnd:'2000-01-31',active:false});
    const cash = accounts.find(a=>a.code==='1000');
    if (!cash) throw Error('The cash account is unavailable.');
    // A dedicated ledger keeps the sample statement separate from every existing bank.
    const bankCode = Array.from({length:900},(_,i)=>String(9000+i)).find(code=>!accounts.some(a=>a.code===code));
    if (!bankCode) throw Error('No available sample bank account code.');
    const bank = {name:'Sample clearing account',code:bankCode,id:'sample-clearing'};
    add('ERP_Accounts',bank.id,{name:bank.name,code:bank.code,type:'Asset',active:true});
    add('ERP_BankAccounts',bank.id,{name:bank.name,accountId:bank.id,accountCode:bank.code,institution:'Example Bank',kind:'Bank',color:'#234d77',lastFour:'0001',active:true});
    for (const section of erpNavigation) for (const item of section.items) {
      if (item.href || ['customers','banking-overview','add-bank-account','transaction-rules','banking-preferences','manual-journals','bulk-update','chart-of-accounts','transaction-locking'].includes(item.slug) || section.slug==='reports-and-analysis') continue;
      const id = 'sample-'+item.slug;
      const value = {number:'SAMPLE-'+item.slug.toUpperCase(),module:item.label,moduleSlug:item.slug,date,dueDate:date,amount:125,currency:'QAR',
        contact:section.slug==='purchases'?vendor:customer,customerId:clientId,memo:'Synthetic example',status:'Draft',
        items:[{itemName:'Sample service',quantity:1,rate:125,amount:125}],frequency:'Monthly',nextRunDate:date};
      add('ERP_Transactions',id,value);
    }
    const revenue = accounts.find(a=>a.code==='4000');
    if (!revenue) throw Error('The revenue account is unavailable.');
    add('ERP_Journals','sample-manual',{journalNumber:'SAMPLE-JOURNAL',date,memo:'Example service paid into sample clearing account',sourceType:'Manual Journal',sourceId:'',status:'Posted',
      lines:[{accountId:bank.id,accountCode:bank.code,accountName:bank.name,debit:125,credit:0},{accountId:revenue.id,accountCode:revenue.code,accountName:revenue.name,debit:0,credit:125}]});
    const client = doc(db,'CRM_Clients',clientId);
    const priorClient = await tx.get(client);
    const refs = entries.map(item=>doc(db,item.group,item.id));
    const prior = await Promise.all(refs.map(ref=>tx.get(ref)));
    if (prior.some(row=>row.exists())) throw Error('A sample identifier is in use. Existing records were preserved.');
    entries.forEach((item,index)=>tx.set(refs[index],{...item.value,createdAt:serverTimestamp()}));
    if (priorClient.exists()) {
      const rows = priorClient.data().kycDocuments || [];
      const template = defaultKYCDocuments.find(k=>k.id==='aoa')!;
      if (rows.some((row:{documentId:string;fileName?:string})=>row.documentId===template.id && !row.fileName)) {
        tx.set(doc(client,'kycFiles','sample-articles','parts','0'),{bytes:Bytes.fromUint8Array(new TextEncoder().encode('Fictional sample articles for the CRM demo.'))});
        tx.update(client,{updatedAt:serverTimestamp(),kycDocuments:rows.map((row:{documentId:string})=>row.documentId===template.id?{...row,fileName:'sample-articles.txt',fileUrl:'',attachmentId:'sample-articles',parts:1,status:'Valid'}:row)});
      }
    }
    tx.set(marker,{loadedAt:serverTimestamp()});
    return true;
  });
}
