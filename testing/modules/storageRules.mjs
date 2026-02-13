import { httpRequest } from '../utils/http.mjs';
import { config } from '../utils/env.mjs';
import { getAdminServices } from '../utils/firebaseAdmin.mjs';

export const run = async (context) => {
  const checks = [];
  const sessionA = context.sessions.widgetA;
  const sessionB = context.sessions.widgetB;
  const objectName = `widget_uploads/${sessionA.widgetId}/${sessionA.sessionId}/certifier.png`;
  const data = Buffer.from('test-png');
  const bucket = config.storageBucket || context.env.storageBucket;
  const uploadUrl = bucket
    ? `https://firebasestorage.googleapis.com/v0/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(objectName)}`
    : null;

  const formatRes = (res) => {
    if (!res) return 'no response';
    const status = res.status ? `status ${res.status}` : 'no status';
    const errMsg = res?.json?.error?.message || '';
    const text = res.text ? res.text.slice(0, 200) : '';
    const detail = errMsg || text;
    return detail ? `${status} ${detail}` : status;
  };

  const { firestore } = getAdminServices();
  const ownerDoc = await firestore
    .collection('widgetSessionOwners')
    .doc(`${sessionA.widgetId}_${sessionA.sessionId}`)
    .get();
  const ownerData = ownerDoc.exists ? ownerDoc.data() : null;
  const ownerMatch = ownerData?.visitorUid === sessionA.visitor.uid;
  checks.push({
    name: 'widgetSessionOwner matches visitor',
    ok: Boolean(ownerMatch),
    details: ownerData ? `${ownerData.visitorUid} vs ${sessionA.visitor.uid}` : 'missing'
  });

  const uploadWithToken = async (idToken) => {
    if (!uploadUrl) {
      throw new Error('storageBucket missing');
    }
    const headers = {
      'Content-Type': 'image/png',
      ...(idToken ? { Authorization: `Firebase ${idToken}` } : {})
    };
    let res = await httpRequest({
      method: 'POST',
      url: uploadUrl,
      headers,
      body: data
    });
    if (idToken && (res.status === 401 || res.status === 403)) {
      res = await httpRequest({
        method: 'POST',
        url: uploadUrl,
        headers: {
          'Content-Type': 'image/png',
          Authorization: `Bearer ${idToken}`
        },
        body: data
      });
    }
    return res;
  };

  // No auth (unauthenticated app)
  let noAuthDenied = false;
  let noAuthErr = '';
  try {
    const res = await uploadWithToken(null);
    noAuthDenied = res.status === 401 || res.status === 403;
    noAuthErr = formatRes(res);
  } catch (error) {
    noAuthDenied = true;
    noAuthErr = error?.message || String(error);
  }
  checks.push({
    name: 'storage upload without auth denied',
    ok: noAuthDenied,
    details: noAuthDenied ? 'denied' : `allowed (${noAuthErr})`.trim()
  });

  // Wrong visitor token
  let wrongDenied = false;
  let wrongErr = '';
  try {
    const res = await uploadWithToken(sessionB.visitor.idToken);
    wrongDenied = res.status === 401 || res.status === 403;
    wrongErr = formatRes(res);
  } catch (error) {
    wrongDenied = true;
    wrongErr = error?.message || String(error);
  }
  checks.push({
    name: 'storage upload wrong visitor denied',
    ok: wrongDenied,
    details: wrongDenied ? 'denied' : `allowed (${wrongErr})`.trim()
  });

  // Correct visitor token
  let correctAllowed = true;
  let correctErr = '';
  try {
    const res = await uploadWithToken(sessionA.visitor.idToken);
    correctAllowed = res.status >= 200 && res.status < 300;
    correctErr = formatRes(res);
  } catch (error) {
    correctAllowed = false;
    correctErr = error?.message || String(error);
  }
  checks.push({
    name: 'storage upload correct visitor allowed',
    ok: correctAllowed,
    details: correctAllowed ? 'ok' : `denied (${correctErr})`.trim()
  });

  // Team member token should be denied (not owner)
  let teamDenied = false;
  let teamErr = '';
  try {
    const res = await uploadWithToken(context.sessions.aAdmin.idToken);
    teamDenied = res.status === 401 || res.status === 403;
    teamErr = formatRes(res);
  } catch (error) {
    teamDenied = true;
    teamErr = error?.message || String(error);
  }
  checks.push({
    name: 'storage upload team member denied',
    ok: teamDenied,
    details: teamDenied ? 'denied' : `allowed (${teamErr})`.trim()
  });

  return { name: 'storageRules', status: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks };
};
