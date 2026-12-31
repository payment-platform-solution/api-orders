import '../config/env.js';
import { migrate } from './migrate.js';

const applied = await migrate();
console.log(applied.length ? `Migrations aplicadas: ${applied.join(', ')}` : 'Nenhuma migration pendente.');
