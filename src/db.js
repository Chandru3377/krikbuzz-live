const { MongoClient } = require('mongodb');
// State lives in memory and is written through to MongoDB, so it survives restarts.
async function connect() {
  const data = { users: [], balls: [], predictions: [], chat: [] };
  if (!process.env.MONGODB_URI) {
    console.warn('MONGODB_URI not set: data is lost on restart');
    return { data, save: async () => {}, prune: async () => {} };
  }
  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  const db = client.db('krikbuzz');
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('balls').createIndex({ seq: 1 }, { unique: true });
  for (const name of Object.keys(data)) {
    const sort = name === 'balls' ? { seq: -1 } : { _id: -1 };
    const limit = name === 'balls' ? 20000 : name === 'chat' ? 100 : 0;
    data[name] = (await db.collection(name).find().sort(sort).limit(limit).toArray()).reverse();
  }
  const save = (name, doc) => db.collection(name).replaceOne({ _id: doc.id }, { ...doc, _id: doc.id }, { upsert: true })
    .catch(e => console.error('db', e.message));
  const prune = seq => db.collection('balls').deleteMany({ seq: { $lte: seq } })
    .catch(e => console.error('db', e.message));
  return { data, save, prune, close: () => client.close() };
}
module.exports = connect;
