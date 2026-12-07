import { seedDatabase } from './seed';

async function main() {
  const force = process.argv.includes('--force');
  const result = await seedDatabase({ force });
  if (!result.seeded) {
    console.log('Database already contains data. Use "npm run seed -- --force" to reset the demo database.');
    return;
  }
  console.log('\nCampus Flow demo database seeded successfully.\n');
  console.log('Demo accounts');
  console.log('─────────────');
  for (const account of Object.values(result.accounts)) {
    console.log(`${account.name.padEnd(16)} ${account.email.padEnd(30)} ${account.password}`);
  }
  console.log('\nGroup order join code: FLOW25');
  console.log('College: Northbridge Institute of Technology\n');
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
