const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');
exports.handler = async event => {
 if(event.httpMethod==='OPTIONS') return response(204,{}); if(event.httpMethod!=='POST') return response(405,{success:false,message:'Method tidak diizinkan.'});
 try {
  const {fb,uid}=await requireUser(event); const {code}=parseBody(event); const referralCode=String(code||'').trim().toUpperCase();
  if(!referralCode) throw Object.assign(new Error('Link referral tidak valid.'),{statusCode:400});
  const db=fb.firestore(), profiles=db.collection('profiles');
  const result=await db.runTransaction(async tx=>{
   const meRef=profiles.doc(uid), me=await tx.get(meRef); if(!me.exists) throw new Error('Profil akun tidak ditemukan.');
   if(me.data().referredBy || me.data().referralRewarded) return {rewarded:false,message:'Referral akun ini sudah pernah diproses.'};
   const qs=await profiles.where('referralCode','==',referralCode).limit(1).get(); if(qs.empty) throw new Error('Pemilik referral tidak ditemukan.');
   const inviterDoc=qs.docs[0]; if(inviterDoc.id===uid) throw new Error('Tidak bisa memakai link referral sendiri.');
   const inviter=await tx.get(inviterDoc.ref); if(!inviter.exists) throw new Error('Pemilik referral tidak ditemukan.');
   tx.update(meRef,{balance:fb.firestore.FieldValue.increment(500),referredBy:inviterDoc.id,referralRewarded:true,updatedAt:fb.firestore.FieldValue.serverTimestamp()});
   tx.update(inviterDoc.ref,{balance:fb.firestore.FieldValue.increment(2000),updatedAt:fb.firestore.FieldValue.serverTimestamp()});
   tx.create(db.collection('referral_rewards').doc(uid),{newUserId:uid,inviterId:inviterDoc.id,code:referralCode,newUserBonus:500,inviterBonus:2000,createdAt:fb.firestore.FieldValue.serverTimestamp()});
   return {rewarded:true,message:'Referral berhasil! Kamu mendapat bonus Rp500.'};
  }); return response(200,{success:true,...result});
 }catch(e){return fail(e)}
};
