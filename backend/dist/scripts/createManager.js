import argon2 from 'argon2';
import db from '../db/knex';
async function createManager() {
    const args = process.argv.slice(2);
    if (args.length < 2) {
        console.error('Usage: npm run create-manager <username> <password>');
        process.exit(1);
    }
    const [username, password] = args;
    try {
        const password_hash = await argon2.hash(password);
        await db('managers').insert({
            username,
            password_hash,
        });
        console.log(`Manager ${username} created successfully.`);
        process.exit(0);
    }
    catch (error) {
        if (error.code === 'SQLITE_CONSTRAINT') {
            console.error('Error: Username already exists.');
        }
        else {
            console.error('Error creating manager:', error);
        }
        process.exit(1);
    }
}
createManager();
