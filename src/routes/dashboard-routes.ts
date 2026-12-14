import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { prisma } from '../db';

const router = Router();

router.get("/stats", authMiddleware, async (req, res) => {

    try {
        const userId = req.userId as string;

        // 1. Fetch all reviews for this user's repositories
        const reviews = await prisma.review.findMany({
            where: {
                pullRequest: {
                    repo: {
                        userId: userId
                    }
                }
            }
        })

        // 2. Calculate the stats
        const totalReviews = reviews.length;

        let totalCost = 0;
        let totalLatency = 0;

        reviews.forEach((review) => {
            totalCost += review.cost;
            totalLatency += review.latencyMs || 0;
        })

        const avgLantency = totalReviews > 0 ? (totalLatency / totalReviews) : 0;

        // 3. Send the data back
        res.json({
            totalReviews,
            totalCost: totalCost.toFixed(4),
            totalLatency: Math.round(totalLatency)
        })
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Internal error"
        });

    }
})


router.get("/reviews", authMiddleware, async (req, res) => {

    try {
    const userId = req.userId as string;

    // 1. Fetch the PRs with their relations
    const pullRequests = await prisma.pullRequest.findMany({
        where: {
            repo: {
                userId: userId
            }
        },
        include: {
            repo: true,
            review: true
        },
        orderBy: {
            createdAt: 'desc'
        }
    })

    // 2. Send the data back
    res.json({
        reviews: pullRequests
    })

} catch (error) {
    console.log(error);
    res.status(500).json({
        message: "Internal Server Error"
    })
}

})

export default router