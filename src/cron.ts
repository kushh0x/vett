import { prisma } from './db';

export const startTokenCleanupJob = () => {
    setInterval(async () => {

        try {
            const deleted = await prisma.tokens.deleteMany({
                where: {
                    expiresAt: {
                        lt: new Date()      
                    }
                }
            });
            console.log(`Deleted ${deleted.count} expired tokens`);
        }
        catch(error) {
            console.log("Error while cleaning the tokens: " + error);
        }
    }, 24 * 60 * 60 * 1000);
}
