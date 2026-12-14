import "dotenv/config";
import {Queue} from 'bullmq';
import Redis from 'ioredis';

const redisConnection = new Redis(process.env.REDIS_URL  || "redis://localhost:6379" , {
    maxRetriesPerRequest: null      
})

export const prReviewQueue = new Queue("pr-review-queue" , {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 1000
        }
    }
})

