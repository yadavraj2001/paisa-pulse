import { createClient } from '@libsql/client/web';
import { createApp } from './src/paisa-http.mjs';
import { libsqlStore } from './store.mjs';

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const store = url && authToken ? libsqlStore(createClient({ url, authToken })) : undefined;
const app = createApp({ store, cloud: true, publicOrigin: process.env.PUBLIC_ORIGIN, secureCookies: true });
app.listen(Number(process.env.PORT ?? 3000));
