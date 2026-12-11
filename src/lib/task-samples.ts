import { Timestamp, doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { app, auth, db } from './firebase';
import { blankItem, updateWork } from './engagement-workspace';
import { addRibbonExamples } from './sample-ribbons';
import { defaultKYCDocuments } from './auditx-crm';
import { ensureERPAccounts } from './erp-ledger';

export const sampleAllowed = () => ['demo-auditx','nad-auditx-client-demo'].includes(app.options.projectId || '');
const portrait=(index:number)=>new Promise<string>((resolve,reject)=>{
  const skin=['#d99d79','#e4b18d','#bc805e','#edc6a0'][index%4], hair=['#1d2939','#28231f','#38251f','#20242b'][index%4], shirt=['#285b83','#4f6d59','#735a84','#8a624e'][index%4];
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#e9f1fa"/><path d="M12 96c3-23 15-34 36-34s33 11 36 34" fill="${shirt}"/><ellipse cx="48" cy="40" rx="21" ry="25" fill="${skin}"/><path d="M27 41c-4-22 7-34 22-34 16 0 25 12 20 35l-5-12c-11 5-22 1-31-4z" fill="${hair}"/><circle cx="40" cy="42" r="2" fill="#243044"/><circle cx="56" cy="42" r="2" fill="#243044"/><path d="M42 53q6 5 12 0" fill="none" stroke="#8d5249" stroke-width="2" stroke-linecap="round"/></svg>`;
  const image=new Image();
  image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;canvas.getContext('2d')?.drawImage(image,0,0);const data=canvas.toDataURL('image/webp',.8);URL.revokeObjectURL(image.src);data.startsWith('data:image/webp;base64,')?resolve(data):reject(Error('This browser cannot create the sample profile images.'));};
  image.onerror=()=>reject(Error('Could not create the sample profile images.'));
  image.src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
});

export async function addSixMonthAuditDemo() {
  if (!sampleAllowed()) throw Error('Six-month sample data is limited to the demo or local emulator project.');
  if (!auth.currentUser) throw Error('Sign in to load examples.');
  await addSamplePortfolio();
  const uid = auth.currentUser.uid;
  const actor = auth.currentUser.email || uid;
  const marker = doc(db,'CRM_Settings','sample-audit-six-month-v2');
  const sampleStaffNames=['Aiko Tanaka','Mei Lin','Priya Raman','Sora Kim','Haruto Watanabe','Ananya Das','Jia Wen','Nari Choi'];
  const portraits=await Promise.all(sampleStaffNames.map((_,index)=>portrait(index)));
  const roles=['Senior Assurance Manager','Audit Senior','Assurance Associate','Audit Associate'];
  await Promise.all(sampleStaffNames.map((name,index)=>setDoc(doc(db,'CRM_TaskPeople',`sample-task-manager-v1-p${index}`),{name,avatarData:portraits[index],teamId:`sample-task-manager-v1-t${Math.floor(index/4)}`,capacity:32,active:true,employeeCode:`NAD-S${String(index+1).padStart(3,'0')}`,jobTitle:roles[index%roles.length],email:`${name.toLowerCase().replace(/\s+/g,'.')}@example.test`,joinDate:`${2021+Math.floor(index/4)}-${String((index%4)*3+1).padStart(2,'0')}-01`,employmentType:'Full-time',officeLocation:'Doha, Qatar',updatedAt:serverTimestamp()},{merge:true})));
  await Promise.all(['Asia-Pacific Assurance','Asia-Pacific Controls'].map((name,index)=>updateDoc(doc(db,'CRM_Teams',`sample-task-manager-v1-t${index}`),{name:'Sample · '+name,teamManagerName:sampleStaffNames[index*4],members:sampleStaffNames.slice(index*4,index*4+4).map((_,memberIndex)=>`sample-task-manager-v1-p${index*4+memberIndex}`),updatedAt:serverTimestamp()})));
  const accounts = await ensureERPAccounts();
  const account = (code:string) => {
    const found=accounts.find(row=>row.code===code&&row.active);
    if(!found) throw Error(`The demo needs an active ${code} ledger account.`);
    return found;
  };
  const bank=account('1000'), receivable=account('1100'), revenue=account('4000');
  const payable=account('2000'), expenses=account('6000');
  const now = new Date();
  const currentMonth = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  const monthAt = (offset:number) => new Date(Date.UTC(currentMonth.getUTCFullYear(),currentMonth.getUTCMonth()+offset,1));
  const monthKey = (date:Date) => date.toISOString().slice(0,7);
  const dateAt = (date:Date,day:number) => new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()),12));
  const money=(value:number)=>Math.round(value*100)/100;
  // Link the existing demo ledger movements to a sample bank account so the
  // Banking dashboard can show a starting balance and six months of activity.
  const sampleBankRef=doc(db,'ERP_BankAccounts','sample-auditx-operating-bank');
  let sampleBankCreated=false;
  if (!(await getDoc(sampleBankRef)).exists()) {
    const equity=account('3000');
    const openingDate=monthKey(monthAt(-5))+'-01';
    const openingJournalRef=doc(db,'ERP_Journals','sample-auditx-bank-opening');
    const sampleBankBatch=writeBatch(db);
    sampleBankBatch.set(sampleBankRef,{name:'Sample Operating Account',institution:'QNB · Fictional Demo',accountNumber:'QA00NADAUDITX0001',lastFour:'0001',color:'#165eae',kind:'Bank',active:true,openingBalance:325000,accountId:bank.id,accountCode:bank.code,createdAt:serverTimestamp()});
    sampleBankBatch.set(openingJournalRef,{journalNumber:'GJ-SAMPLE-OPEN',date:openingDate,memo:'Sample bank opening balance',sourceType:'Opening Balance',sourceId:sampleBankRef.id,status:'Posted',lines:[{accountId:bank.id,accountCode:bank.code,accountName:bank.name,debit:325000,credit:0,memo:'Fictional opening balance'},{accountId:equity.id,accountCode:equity.code,accountName:equity.name,debit:0,credit:325000,memo:'Fictional opening balance'}],createdAt:Timestamp.fromDate(dateAt(monthAt(-5),1))});
    await sampleBankBatch.commit();
    sampleBankCreated=true;
  }
  if ((await getDoc(marker)).exists()) return sampleBankCreated;
  const sampleClients = ['Example Falcon Trading','Example Cedar Consulting','Example Pearl Logistics','Example Dune Services','Example Meridian Foods','Example Horizon Marine'];
  const taskTitles = ['Independence and acceptance review','Document audit planning','Test revenue samples','Review control exceptions','Complete manager review','Prepare close memorandum'];
  const eventTitles = ['Engagement opened','Planning approved','Fieldwork started','Evidence review completed','Manager review recorded','Audit file closed'];
  const statuses=['Final Sign-off','Final Sign-off','Review','Review','In Progress','Planning'] as const;
  const batch=writeBatch(db);
  const followUps: Array<()=>Promise<void>>=[];
  for(let monthIndex=0;monthIndex<6;monthIndex++){
    const month=monthAt(monthIndex-5), key=monthKey(month), monthName=new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(month);
    const clientId=`sample-audit-sixm-c${monthIndex+1}`, clientRef=doc(db,'CRM_Clients',clientId);
    const legalName=sampleClients[monthIndex];
    const kyc=defaultKYCDocuments.map((entry,index)=>({...entry,status:index<3?'Valid':'Missing',referenceNumber:`DEMO-${monthIndex+1}-${index+1}`,fileName:'',fileUrl:''}));
    batch.set(clientRef,{code:`SIXM-C${String(monthIndex+1).padStart(2,'0')}`,legalName,registeredAddress:'Doha, Qatar',legalStructure:'W.L.L.',industry:['Logistics','Consulting','Transport','Professional Services','Food Distribution','Marine Services'][monthIndex],crNumber:`DEMO-CR-${String(monthIndex+1).padStart(4,'0')}`,tin:'',fiscalYearEnd:`${month.getUTCFullYear()}-12-31`,status:'Active',followUpStatus:monthIndex%3===0?'Follow-Up Due':'Re-appointed',contacts:[{name:'Example Finance Contact',role:'Finance Manager',email:`finance${monthIndex+1}@example.test`,phone:'+974 4000 0000',isPrimary:true}],leadPartner:'Sample Partner',engagementManager:`Amina Noor`,kycDocuments:kyc,createdAt:Timestamp.fromDate(dateAt(month,1)),updatedAt:Timestamp.fromDate(dateAt(month,25))});
    const sourceAmount=money(18000+monthIndex*1400);
    const invoiceAmount=money(28000+monthIndex*2250);
    const teamId='sample-task-manager-v1-t'+(monthIndex%2);
    const staffId='sample-task-manager-v1-p'+(monthIndex%4);
    for(let engagementIndex=0;engagementIndex<2;engagementIndex++){
      const engagementId=`sample-audit-sixm-e${monthIndex+1}-${engagementIndex+1}`;
      const engagementRef=doc(db,'CRM_Engagements',engagementId);
      const engagementCode=`SIXM-${key.replace('-','')}-${engagementIndex+1}`;
      const engagementStatus=statuses[monthIndex];
      const engagementName=engagementIndex===0?'Statutory Audit':'Internal Controls Review';
      const start=monthKey(new Date(Date.UTC(month.getUTCFullYear(),0,1)))+'-01';
      const end=`${month.getUTCFullYear()}-12-31`;
      batch.set(engagementRef,{code:engagementCode,clientId,clientName:legalName,type:engagementName,templateName:engagementName,assuranceFramework:'IFRS',financialYear:month.getUTCFullYear(),periodStart:start,periodEnd:end,materiality:50000+monthIndex*5000,teamId,teamName:monthIndex%2?'Sample · Asia-Pacific Controls':'Sample · Asia-Pacific Assurance',teamManager:sampleStaffNames[(monthIndex%4)],teamMembers:[staffId],planningTarget:key+'-05',executionTarget:key+'-15',completionTarget:key+'-25',status:'Planning',documents:[],createdAt:Timestamp.fromDate(dateAt(month,3)),updatedAt:Timestamp.fromDate(dateAt(month,25))});
      followUps.push(()=>updateDoc(engagementRef,{status:engagementStatus,updatedAt:Timestamp.fromDate(dateAt(month,25))}));
      const completionCount=monthIndex<3?6:monthIndex===3?4:monthIndex===4?2:1;
      for(let taskIndex=0;taskIndex<6;taskIndex++){
        const taskKey=`sixm-${monthIndex+1}-${engagementIndex+1}-${taskIndex+1}`;
        const state=taskIndex<completionCount?'Resolved':taskIndex===completionCount?'In Review':'Open';
        const startDay=5+taskIndex*3, dueDay=Math.min(28,startDay+4);
        const startDate=monthKey(month)+`-${String(startDay).padStart(2,'0')}`;
        const dueDate=monthKey(month)+`-${String(dueDay).padStart(2,'0')}`;
        batch.set(doc(db,'CRM_DemoTaskHistory',taskKey),{id:taskKey,engagementId,engagementCode,engagementName:legalName,taskTitle:taskTitles[taskIndex],owner:sampleStaffNames[monthIndex%4],personId:staffId,teamId,startDate,dueDate,hours:4+taskIndex*2,priority:taskIndex<2?'High':taskIndex<4?'Medium':'Low',status:state,dependency:taskIndex===3?`sixm-${monthIndex+1}-${engagementIndex+1}-3`:'',createdAt:Timestamp.fromDate(dateAt(month,startDay)),completedAt:state==='Resolved'?Timestamp.fromDate(dateAt(month,dueDay)):null,actor,month:key});
      }
      const activityRef=doc(db,'CRM_Activity',`sample-audit-sixm-act-${monthIndex+1}-${engagementIndex+1}`);
      batch.set(activityRef,{entityType:'CRM_Engagements',entityId:engagementId,action:eventTitles[Math.min(monthIndex,5)],details:`${monthName} · ${engagementCode} · ${engagementStatus}`,actorUid:uid,actorEmail:actor,createdAt:Timestamp.fromDate(dateAt(month,8+engagementIndex*9))});

      const quoteId=`sample-audit-sixm-quote-${monthIndex+1}-${engagementIndex+1}`;
      const invoiceId=`sample-audit-sixm-invoice-${monthIndex+1}-${engagementIndex+1}`;
      const paymentId=`sample-audit-sixm-payment-${monthIndex+1}-${engagementIndex+1}`;
      const quoteNumber=`QUO-S6-${key.replace('-','')}-${engagementIndex+1}`;
      const invoiceNumber=`INV-S6-${key.replace('-','')}-${engagementIndex+1}`;
      const paymentNumber=`PAY-S6-${key.replace('-','')}-${engagementIndex+1}`;
      if (engagementIndex === 0) {
        const vendor = ['Lotus Office Supplies','Pacific Assurance Tools','Sakura Business Travel','Jade Technology Services','Orchid Records Storage','Evergreen Professional Services'][monthIndex];
        const billId = `sample-audit-sixm-bill-${monthIndex+1}`;
        const expenseId = `sample-audit-sixm-expense-${monthIndex+1}`;
        const billAmount = money(2400 + monthIndex * 180);
        const expenseAmount = money(820 + monthIndex * 95);
        const billDate = dateAt(month, 9), expenseDate = dateAt(month, 18);
        batch.set(doc(db,'ERP_Transactions',billId),{number:`BILL-S6-${key.replace('-','')}`,module:'Bill',moduleSlug:'bills',contact:vendor,date:key+'-09',dueDate:dateAt(month,28).toISOString().slice(0,10),amount:billAmount,status:'Awaiting Payment',memo:`Fictional audit operations supplier · ${monthName}`,currency:'QAR',items:[{itemName:'Audit operations support',quantity:1,rate:billAmount,amount:billAmount,accountCode:'6000'}],journalId:`${billId}-journal`,createdAt:Timestamp.fromDate(billDate)});
        batch.set(doc(db,'ERP_Journals',`${billId}-journal`),{journalNumber:`GJ-${key.replace('-','')}-B`,date:key+'-09',memo:`Supplier bill · ${vendor}`,sourceType:'Bill',sourceId:billId,status:'Posted',lines:[{accountId:expenses.id,accountCode:'6000',accountName:expenses.name,debit:billAmount,credit:0,memo:vendor},{accountId:payable.id,accountCode:'2000',accountName:payable.name,debit:0,credit:billAmount,memo:vendor}],createdAt:Timestamp.fromDate(billDate)});
        batch.set(doc(db,'ERP_Transactions',expenseId),{number:`EXP-S6-${key.replace('-','')}`,module:'Expense',moduleSlug:'expenses',contact:sampleStaffNames[monthIndex%4],date:key+'-18',amount:expenseAmount,status:'Reimbursable',memo:`Fictional fieldwork travel and audit supplies · ${monthName}`,currency:'QAR',items:[{itemName:'Fieldwork expenses',quantity:1,rate:expenseAmount,amount:expenseAmount,accountCode:'6000'}],journalId:`${expenseId}-journal`,createdAt:Timestamp.fromDate(expenseDate)});
        batch.set(doc(db,'ERP_Journals',`${expenseId}-journal`),{journalNumber:`GJ-${key.replace('-','')}-X`,date:key+'-18',memo:`Fieldwork expenses · ${sampleStaffNames[monthIndex%4]}`,sourceType:'Expense',sourceId:expenseId,status:'Posted',lines:[{accountId:expenses.id,accountCode:'6000',accountName:expenses.name,debit:expenseAmount,credit:0,memo:'Fieldwork'},{accountId:bank.id,accountCode:'1000',accountName:bank.name,debit:0,credit:expenseAmount,memo:'Card payment'}],createdAt:Timestamp.fromDate(expenseDate)});
      }
      batch.set(doc(db,'ERP_Transactions',quoteId),{number:quoteNumber,module:'Estimate',moduleSlug:'estimates',contact:legalName,customerId:clientId,companyName:legalName,date:key+'-02',expiryDate:dateAt(month,28).toISOString().slice(0,10),amount:sourceAmount,status:monthIndex===0?'Expired':'Sent',subject:`${engagementName} · ${monthName}`,memo:`Sample quotation for ${engagementCode}`,referenceNumber:engagementCode,currency:'QAR',items:[{itemName:engagementName,description:`Audit services for ${monthName}`,quantity:1,rate:sourceAmount,amount:sourceAmount,accountCode:'4000'}],createdAt:Timestamp.fromDate(dateAt(month,2))});
      const paidAmount=money(invoiceAmount*.68);
      const invoiceDate=dateAt(month,12), paymentDate=dateAt(month,21);
      batch.set(doc(db,'ERP_Transactions',invoiceId),{number:invoiceNumber,module:'Invoice',moduleSlug:'invoices',contact:legalName,customerId:clientId,companyName:legalName,date:key+'-12',dueDate:dateAt(month,30).toISOString().slice(0,10),amount:invoiceAmount,paidAmount,status:'Partially Paid',subject:`${engagementName} · ${monthName}`,memo:`Six-month demo invoice for ${engagementCode}`,referenceNumber:engagementCode,currency:'QAR',items:[{itemName:engagementName,description:`Professional audit services · ${monthName}`,quantity:1,rate:invoiceAmount,amount:invoiceAmount,accountCode:'4000'}],journalId:`${invoiceId}-journal`,createdAt:Timestamp.fromDate(invoiceDate)});
      batch.set(doc(db,'ERP_Journals',`${invoiceId}-journal`),{journalNumber:`GJ-${key.replace('-','')}-${engagementIndex+1}`,date:key+'-12',memo:`Invoice ${invoiceNumber} · ${legalName}`,sourceType:'Invoice',sourceId:invoiceId,status:'Posted',lines:[{accountId:receivable.id,accountCode:'1100',accountName:receivable.name,debit:invoiceAmount,credit:0,memo:invoiceNumber},{accountId:revenue.id,accountCode:'4000',accountName:revenue.name,debit:0,credit:invoiceAmount,memo:invoiceNumber}],createdAt:Timestamp.fromDate(invoiceDate)});
      batch.set(doc(db,'ERP_Transactions',paymentId),{number:paymentNumber,module:'Payment',moduleSlug:'payments-received',contact:legalName,customerId:clientId,companyName:legalName,date:key+'-21',amount:paidAmount,status:'Paid',referenceNumber:invoiceNumber,paymentMode:'Bank Transfer',allocations:[{invoiceId,amount:paidAmount}],unusedAmount:0,memo:`Sample payment received · ${monthName}`,journalId:`${paymentId}-journal`,createdAt:Timestamp.fromDate(paymentDate)});
      batch.set(doc(db,'ERP_Journals',`${paymentId}-journal`),{journalNumber:`GJ-${key.replace('-','')}-P${engagementIndex+1}`,date:key+'-21',memo:`Payment ${paymentNumber} · ${legalName}`,sourceType:'Payment',sourceId:paymentId,status:'Posted',lines:[{accountId:bank.id,accountCode:'1000',accountName:bank.name,debit:paidAmount,credit:0,memo:paymentNumber},{accountId:receivable.id,accountCode:'1100',accountName:receivable.name,debit:0,credit:paidAmount,memo:invoiceNumber}],createdAt:Timestamp.fromDate(paymentDate)});
    }
  }
  batch.set(marker,{loadedAt:serverTimestamp(),uid,months:6,engagementCount:12,invoiceCount:12,quotationCount:12});
  await batch.commit();
  await Promise.all(followUps.map(update=>update()));
  for(let monthIndex=0;monthIndex<6;monthIndex++) for(let engagementIndex=0;engagementIndex<2;engagementIndex++){
    const engagementId=`sample-audit-sixm-e${monthIndex+1}-${engagementIndex+1}`, month=monthAt(monthIndex-5), key=monthKey(month);
    const titles=['Client acceptance and independence','Risk assessment and audit strategy','Revenue and receivables testing','Control walkthroughs and substantive tests','Review exceptions and proposed adjustments','Manager review and audit completion'];
    const cycles=['Planning','Planning','Fieldwork','Fieldwork','Completion','Completion'];
    for(let i=0;i<titles.length;i++){
      const workKey=`sixm-proc-${i+1}`;
      const item={...blankItem(titles[i]),owner:sampleStaffNames[(monthIndex+i)%4],due:key+'-'+String(10+i*2).padStart(2,'0'),notes:`Cycle: ${cycles[i]}\nFictional sample workpaper steps for local UI testing.`,priority:i<2?'High' as const:'Medium' as const};
      try { await updateWork(engagementId,'procedures',workKey,item,null,false); } catch(error) { if(!(error instanceof Error)||!error.message.includes('already')) throw error; }
    }
    const documentKey='sixm-planning-memo';
    const title='Planning memorandum.txt';
    const content=`${title}\n${key} · ${engagementId}\nSynthetic audit documentation for NAD AuditX local testing.\nRisk assessment, materiality, team allocation, and planned audit response.`;
    await updateWork(engagementId,'documents',documentKey,{...blankItem(title),owner:sampleStaffNames[monthIndex%4],due:key+'-15',notes:'Fictional planning reference. Contains no client data.'},null,false,new File([content],title,{type:'text/plain'}));
  }
  return true;
}

export async function addSamplePortfolio() {
  if (!sampleAllowed()) throw Error('Sample data requires the demo or local emulator project.');
  if (!auth.currentUser) throw Error('Sign in to load examples.');
  const actor = auth.currentUser.email || auth.currentUser.uid;
  const uid = auth.currentUser.uid;
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar'}).format(new Date());
  function date(offset:number) {
    const day = new Date(today+'T12:00:00Z');
    day.setUTCDate(day.getUTCDate()+offset);
    return day.toISOString().slice(0,10);
  }
  const end = today.slice(0,4)+'-12-31';
  const batchId = 'sample-task-manager-v1';
  const portraits=await Promise.all([0,1,2,3].map(portrait));
  const marker = doc(db,'CRM_Settings',batchId);
  const fresh = await runTransaction(db,async tx=>{
    if ((await tx.get(marker)).exists()) return false;
    const staff = ['Aiko Tanaka','Mei Lin','Priya Raman','Sora Kim'];
    const teams = ['Asia-Pacific Assurance','Asia-Pacific Controls'];
    const clients = ['Example Pearl Logistics','Example Dune Services'];
    const names = ['Confirm independence','Review engagement terms','Document risk assessment','Inspect supplier contracts','Test revenue samples','Reconcile control accounts','Review exceptions','Prepare audit summary'];
    const statuses = ['Resolved','Resolved','In Review','In Progress','Open','Open','In Progress','Open'];
    const ref=(group:string,id:string)=>doc(db,group,batchId+'-'+id);
    const targets = [
      ...teams.map((_,i)=>ref('CRM_Teams','t'+i)),...staff.map((_,i)=>ref('CRM_TaskPeople','p'+i)),
      ...clients.flatMap((_,i)=>[ref('CRM_Clients','c'+i),ref('CRM_Engagements','e'+i)])
    ];
    const prior = await Promise.all(targets.map(r=>tx.get(r)));
    if(prior.some(snapshot=>snapshot.exists())) throw Error('Sample identifiers already exist. Existing records were preserved.');
    teams.forEach((name,i)=>tx.set(ref('CRM_Teams','t'+i),{name:'Sample · '+name,code:'SAMPLE-T'+i,active:true,teamManagerName:staff[i*2],members:[],updatedAt:serverTimestamp()}));
    staff.forEach((name,i)=>tx.set(ref('CRM_TaskPeople','p'+i),{name,teamId:ref('CRM_Teams','t'+Math.floor(i/2)).id,capacity:32,active:true,avatarData:portraits[i],updatedAt:serverTimestamp()}));
    clients.forEach((legalName,i)=>{
      const client=ref('CRM_Clients','c'+i), file=ref('CRM_Engagements','e'+i);
      tx.set(client,{legalName,code:'SAMPLE-C'+(i+1),registeredAddress:'Doha',legalStructure:'W.L.L.',industry:'Services',crNumber:'',tin:'',fiscalYearEnd:end,status:'Active',followUpStatus:'Not Due',contacts:[],leadPartner:'',engagementManager:staff[i*2],kycDocuments:defaultKYCDocuments.map(k=>({documentId:k.id,name:k.name,mandatory:k.mandatory,status:'Missing'}))});
      tx.set(file,{code:'SAMPLE-ENG-0'+(i+1),clientId:client.id,clientName:legalName,financialYear:Number(today.slice(0,4)),type:'Statutory Audit',templateName:'Sample statutory audit',assuranceFramework:'IFRS',periodStart:today.slice(0,4)+'-01-01',periodEnd:end,materiality:20000,status:'Planning',teamId:ref('CRM_Teams','t'+i).id,teamName:'Sample · '+teams[i],teamManager:staff[i*2],teamMembers:[],documents:[],planningTarget:today,executionTarget:date(5),completionTarget:date(14),createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      const items:Record<string,ReturnType<typeof blankItem>>={},states:Record<string,string>={};
      names.forEach((title,n)=>{
        const key='sample-'+n, state=statuses[n];states[key]=state;
        items[key]={...blankItem(title),owner:staff[i*2+n%2],personId:ref('CRM_TaskPeople','p'+(i*2+n%2)).id,teamId:ref('CRM_Teams','t'+i).id,startDate:date(n<4?-2:n-5),due:date(n<4?0:n-3),time:n%2?'14:00':'09:00',hours:2+n%4,priority:n<2?'High':n%2?'Medium':'Low',createdDay:today,finishedDay:state==='Resolved'?today:'',dependency:n===3?'sample-0':n===7?'sample-6':''};
        tx.set(doc(file,'events','sample-'+n),{taskKey:key,uid,actor,action:'tasks · '+title+' · Sample imported',changes:{status:{before:'',after:state}},at:serverTimestamp()});
      });
      tx.set(doc(file,'work','tasks'),{items,states,key:'sample-7',event:'sample-7'});
    });
    tx.set(marker,{loadedAt:serverTimestamp(),uid});
    return true;
  });

  const scope = doc(db,'CRM_Settings','sample-engagement-work-v2');
  if ((await getDoc(scope)).exists()) return (await addRibbonExamples(today)) || fresh;
  // Use the normal workflow so evidence, portal visibility and activity are consistent.
  const examples = [
    ['documents', 'Sample signed engagement letter'],
    ['queries', 'Request the sample trial balance'],
    ['findings', 'Review the sample approval exception'],
    ['reports', 'Sample preliminary audit report'],
  ] as const;
  for (let i = 0; i < 2; i++) {
    const engagement = batchId+'-e'+i;
    for (const [section, title] of examples) {
      const key = 'example-'+section;
      const ref = doc(db,'CRM_Engagements',engagement,'work',section);
      if ((await getDoc(ref)).data()?.items?.[key]) continue;
      const item = {...blankItem(title), owner: i ? 'Leila Reed' : 'Amina Noor', due:date(4), notes:'Fictional example for testing.', shared:section !== 'findings'};
      const file = section === 'documents' ? new File(['Synthetic engagement letter.'], 'example-letter.txt', {type:'text/plain'}) : undefined;
      try { await updateWork(engagement,section,key,item,null,false,file); }
      catch (error) { if (!(await getDoc(ref)).data()?.items?.[key]) throw error; }
    }
  }
  await runTransaction(db, async tx => {
    if ((await tx.get(scope)).exists()) return;
    const entries = [
      {ref:doc(db,'CRM_Roles','sample-reviewer'), value:{name:'Sample reviewer',permissions:['view_engagements','review_procedures'],active:true}},
      {ref:doc(db,'CRM_Templates','sample-review'), value:{name:'Sample assurance review',category:'Statutory Audit',framework:'IFRS',active:true,procedureChecklist:'Inspect the sample contract',version:'v1.0'}},
      {ref:doc(db,'CRM_KYCTemplates','sample-letter'), value:{name:'Sample onboarding letter',authority:'Example practice',mandatory:false,expiryRequired:false,active:true}}
    ];
    const prior = await Promise.all(entries.map(item => tx.get(item.ref)));
    entries.forEach((item,i) => { if (!prior[i].exists()) tx.set(item.ref,item.value); });
    tx.set(scope,{loadedAt:serverTimestamp(),uid});
  });
  await addRibbonExamples(today);
  return true;
}
