require('dotenv').config();
const repo = require('./database');

repo.initSchema();
const { db } = repo;

db.exec('DELETE FROM order_items; DELETE FROM orders;');
db.prepare("DELETE FROM sqlite_sequence WHERE name = 'orders'").run();
db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('orders', 100000)").run();

const count = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
const seq = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'orders'").get().seq;
console.log(`Orders reset (${count} orders). Next Order ID will be ${seq + 1}.`);
