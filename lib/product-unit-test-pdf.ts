'use client'
import type { jsPDF as PDFType } from 'jspdf'

type TestReport={test_kind:'flow'|'hydro';doc_no:string;attempt_no:number;fields:Record<string,string>;readings:Record<string,string>[];result:string|null;completed_at:string|null}
export async function downloadUnitTestPdf({report,oc,product,lineNo,assemblyNo,unitNo}:{report:TestReport;oc:string;product:string;lineNo:number;assemblyNo:string;unitNo:number}){
 const [{default:jsPDF},autoTableModule]=await Promise.all([import('jspdf'),import('jspdf-autotable')])
 const autoTable=autoTableModule.default
 const doc=new jsPDF({format:'a4',unit:'mm',orientation:report.test_kind==='flow'?'landscape':'portrait'})
 const pageW=doc.internal.pageSize.getWidth()
 const margin=15
 const title=report.test_kind==='flow'?'Flow Test':'Hydro Test'
 doc.setFontSize(17);doc.text(`Vithram — ${title}`,margin,17)
 doc.setFontSize(10);doc.text(`Doc No: ${report.doc_no}  |  Attempt: ${report.attempt_no}  |  ${report.result?'Completed '+report.result:'Not completed'}`,margin,24)
 doc.text(`OC: ${oc}  |  Product line: ${lineNo}  |  Product: ${product}`,margin,31)
 doc.text(`Assembly Order: ${assemblyNo}  |  Unit: ${unitNo}`,margin,38)
 const fieldRows=Object.entries(report.fields||{}).map(([k,v])=>[k,String(v||'')])
 autoTable(doc,{startY:44,head:[['Report field','Recorded value']],body:fieldRows.length?fieldRows:[['No header values','']],theme:'grid',margin:{left:margin,right:margin},styles:{fontSize:9,cellPadding:2,overflow:'linebreak'},headStyles:{fillColor:[45,60,78]},columnStyles:{0:{cellWidth:pageW>230?65:55}}})
 const first=(doc as PDFType & {lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY||50
 const colNames=report.test_kind==='flow'?['S.No','Flow','Pressure','Current','R Phase','Y Phase','B Phase','Power']:['Pressure (Bar)','Time Duration','Remarks']
 const rows=(report.readings||[]).map((r,i)=>colNames.map(c=>c==='S.No'?String(i+1):String(r[c]||'')))
 autoTable(doc,{startY:first+8,head:[colNames],body:rows.length?rows:[colNames.map(()=> '')],theme:'grid',margin:{left:margin,right:margin},styles:{fontSize:report.test_kind==='flow'?8:9,cellPadding:2,overflow:'linebreak'},headStyles:{fillColor:[45,60,78]},didDrawPage:()=>{const h=doc.internal.pageSize.getHeight();doc.setFontSize(8);doc.text(`${title} · ${assemblyNo} / Unit ${unitNo}`,margin,h-8)}})
 doc.save(`${title.replace(' ','_')}_${assemblyNo}_Unit_${unitNo}_Attempt_${report.attempt_no}.pdf`)
}
