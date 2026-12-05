import {createApp} from '../src/paisa-http.mjs';
const host=process.env.HOST??'127.0.0.1';
const port=Number(process.env.PORT??4174);
const publicOrigin=process.env.PUBLIC_ORIGIN;
if(publicOrigin && new URL(publicOrigin).origin!==publicOrigin) throw new Error('PUBLIC_ORIGIN must be an origin without a trailing slash or path.');
if(host!=='127.0.0.1' && !publicOrigin?.startsWith('https://')) throw new Error('For a non-loopback host, set an HTTPS PUBLIC_ORIGIN and use a TLS reverse proxy.');
const app=createApp({dbPath:process.env.DB_PATH??'data/paisa.sqlite',publicOrigin});
app.listen(port,host,()=>console.log('Paisa Pulse listening on http://'+host+':'+port));
