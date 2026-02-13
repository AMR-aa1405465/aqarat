import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
async function ensureDir(dirPath) {
    await fs.mkdir(dirPath, { recursive: true });
}
async function copyIfExists(src, dst) {
    try {
        await fs.copyFile(src, dst);
        return true;
    }
    catch {
        return false;
    }
}
async function main() {
    const dbPath = process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data/dev.sqlite3');
    const uploadsDir = process.env.UPLOADS_DIR || path.resolve(process.cwd(), 'uploads');
    const backupRoot = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const targetDir = path.join(backupRoot, stamp);
    await ensureDir(targetDir);
    const dbCopied = await copyIfExists(dbPath, path.join(targetDir, path.basename(dbPath)));
    try {
        await fs.cp(uploadsDir, path.join(targetDir, 'uploads'), { recursive: true });
    }
    catch {
        // Uploads are optional in development.
    }
    console.log(JSON.stringify({
        level: 'info',
        event: 'backup_completed',
        at: new Date().toISOString(),
        targetDir,
        dbCopied,
    }));
}
main().catch((err) => {
    console.error(JSON.stringify({
        level: 'error',
        event: 'backup_failed',
        at: new Date().toISOString(),
        message: err?.message || 'Backup failed',
    }));
    process.exit(1);
});
