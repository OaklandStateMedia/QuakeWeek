// QuakeWeek weekly recap for Bluesky. Node 20+, no dependencies.
const PDS = 'https://bsky.social/xrpc';
const SITE = 'https://quakeweek.fyi';
const DAY = 86400000;
const { BLUESKY_HANDLE, BLUESKY_APP_PASSWORD, ACTION = 'recap', DRY_RUN = 'true' } = process.env;

async function getJSON(url, options = {}, tries = 1) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      return await res.json();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise(r => setTimeout(r, i * 20000));
    }
  }
}

// The 7 full days ending at the most recent Monday 00:00 UTC
function lastWeek(now = new Date()) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  end.setUTCDate(end.getUTCDate() - ((end.getUTCDay() + 6) % 7));
  return { start: new Date(end - 7 * DAY), end };
}

const short = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

async function buildRecap() {
  const { start, end } = lastWeek();
  const query = new URLSearchParams({
    format: 'geojson',
    eventtype: 'earthquake',
    minmagnitude: '4.5',
    starttime: start.toISOString(),
    endtime: end.toISOString()
  });
  const { features } = await getJSON(`https://earthquake.usgs.gov/fdsnws/event/1/query?${query}`, {}, 3);
  // A week with no M4.5+ quakes means bad data, so post nothing
  if (!features?.length) throw new Error('USGS returned no events');

  const atLeast = m => features.filter(f => f.properties.mag >= m).length;
  const top = features.reduce((a, b) => (b.properties.mag > a.properties.mag ? b : a));
  const day = new Date(top.properties.time)
    .toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const place = (top.properties.place || 'location pending').slice(0, 100);

  const big = atLeast(6);

  return [
    `Last Week In Quakes (${short(start)} to ${short(new Date(end - DAY))}):`,
    '',
    `The largest was an M${top.properties.mag.toFixed(1)} that struck ${place} on ${day}.`,
    '',
    `We saw ${atLeast(4.5)} quakes of M4.5+, including ${big || 'none'} of M6+.`,
    '',
    'Map & more c/o quakeweek.fyi'
  ].join('\n');
}

// Bluesky needs byte offsets to make a link clickable
function linkFacets(text) {
  const label = 'quakeweek.fyi';
  const i = text.lastIndexOf(label);
  const byteStart = Buffer.byteLength(text.slice(0, i));
  return [{
    index: { byteStart, byteEnd: byteStart + Buffer.byteLength(label) },
    features: [{ $type: 'app.bsky.richtext.facet#link', uri: SITE }]
  }];
}

async function login() {
  if (!BLUESKY_HANDLE || !BLUESKY_APP_PASSWORD) throw new Error('Missing Bluesky secrets');
  const session = await getJSON(`${PDS}/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: BLUESKY_HANDLE, password: BLUESKY_APP_PASSWORD })
  });
  const auth = { Authorization: `Bearer ${session.accessJwt}` };
  const post = (method, body, type = 'application/json') =>
    getJSON(`${PDS}/${method}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': type },
      body: type === 'application/json' ? JSON.stringify(body) : body
    });
  const get = (method, params) =>
    getJSON(`${PDS}/${method}?${new URLSearchParams(params)}`, { headers: auth });
  return { did: session.did, get, post };
}

// Marks the account as automated. Keeps the rest of the profile.
async function labelAsBot() {
  const { did, get, post } = await login();
  const ref = { repo: did, collection: 'app.bsky.actor.profile', rkey: 'self' };
  // If this fails, save a display name in the Bluesky app first
  const current = await get('com.atproto.repo.getRecord', ref);
  await post('com.atproto.repo.putRecord', {
    ...ref,
    swapRecord: current.cid,
    record: {
      ...current.value,
      labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'bot' }] }
    }
  });
  console.log('Bot label set.');
}

// Link preview card. The thumbnail is optional.
async function linkCard(post) {
  const external = {
    uri: SITE,
    title: 'QuakeWeek',
    description: 'A live map of recent earthquakes, from USGS data.'
  };
  try {
    const res = await fetch(`${SITE}/og-image.png`, { signal: AbortSignal.timeout(20000) });
    const bytes = Buffer.from(await res.arrayBuffer());
    if (res.ok && bytes.length < 1000000) {
      external.thumb = (await post('com.atproto.repo.uploadBlob', bytes, 'image/png')).blob;
    }
  } catch (err) {
    console.warn('No thumbnail:', err.message);
  }
  return { $type: 'app.bsky.embed.external', external };
}

async function recap() {
  const text = await buildRecap();
  console.log(text);
  if (DRY_RUN !== 'false') return console.log('\nDry run: nothing posted.');

  const { did, get, post } = await login();
  // Skip if this week is already posted, so reruns are safe
  const { records } = await get('com.atproto.repo.listRecords', {
    repo: did, collection: 'app.bsky.feed.post', limit: 50
  });
  const heading = text.split('\n')[0];
  if (records.some(r => r.value.text?.startsWith(heading))) {
    return console.log('\nAlready posted this week.');
  }
  await post('com.atproto.repo.createRecord', {
    repo: did,
    collection: 'app.bsky.feed.post',
    record: {
      $type: 'app.bsky.feed.post',
      text,
      facets: linkFacets(text),
      embed: await linkCard(post),
      langs: ['en'],
      createdAt: new Date().toISOString()
    }
  });
  console.log('\nPosted.');
}

await (ACTION === 'label' ? labelAsBot() : recap());
