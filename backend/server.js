import express from 'express';
import {pool} from './src/configs/postgres.db.js';
import { source } from './src/api.provider/greenhouse/greenhouse.js';
await pool.query("SELECT 1");
const app = express();
app.get('/', (req, res) => {
    console.log(source);
    res.send('Hello World!');
});
app.listen(3000, () => {
    console.log('Server is running on port 3000');
})
