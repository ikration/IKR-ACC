/** Creates due recurring drafts once (for cron, if the server's built-in hourly check is disabled). */
import './_boot';
import { pool } from '../src/lib/db';
import { runRecurring } from '../src/lib/recurring';
runRecurring().then((r) => console.log(r)).finally(() => pool.end());
