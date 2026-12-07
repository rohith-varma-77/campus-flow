import { app } from './app';
import { PORT } from './config';
import { seedDatabase } from './seed';
import { cleanupDocuments } from './routes/print.routes';

async function main() {
  try {
    const result = await seedDatabase();
    if (result.seeded) {
      console.log('[seed] Demo data created for Northbridge Institute of Technology');
      console.table(
        Object.values(result.accounts).map((account) => ({
          role: account.name,
          email: account.email,
          password: account.password,
        })),
      );
      console.log('[seed] Demo group join code: FLOW25');
    } else {
      console.log('[seed] Existing database detected — keeping data. Run "npm run seed -- --force" to reset.');
    }
  } catch (error) {
    console.error('[seed] Failed to prepare demo data:', error);
  }

  app.listen(PORT, () => {
    console.log(`\n  Campus Flow API running at http://localhost:${PORT}`);
    console.log(`  Mode: ${process.env.SUPABASE_URL ? 'Supabase' : 'Local demo (SQLite, simulated payments)'}`);
    console.log(`  Health: http://localhost:${PORT}/api/health\n`);
  });

  cleanupDocuments();
  setInterval(cleanupDocuments, 6 * 60 * 60_000);
}

main().catch((error) => {
  console.error('Failed to start Campus Flow:', error);
  process.exit(1);
});
