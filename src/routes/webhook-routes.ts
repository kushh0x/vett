import "dotenv/config";
import { Router } from "express";
import crypto from "crypto";
import { prisma } from "../db";
import { type PullRequestEvent } from "@octokit/webhooks-types";
import { prReviewQueue } from "../queue";

const router = Router();

const WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET as string;

if (!WEBHOOK_SECRET) {
    throw new Error("GITHUB_WEBHOOK_SECRET is missing");
}

router.post("/", async (req: any, res) => {
    try {
        const signature = req.headers["x-hub-signature-256"];

        if (typeof signature !== "string" || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
            return res.status(401).json({
                message: "Invalid or missing webhook signature"
            });
        }

        if (!Buffer.isBuffer(req.rawBody)) {
            return res.status(500).json({
                message: "Unable to verify webhook signature"
            });
        }

        const receivedSignature = Buffer.from(signature.slice(7), "hex");

        const expectedSignature = crypto
            .createHmac("sha256", WEBHOOK_SECRET)
            .update(req.rawBody)
            .digest();

        if (!crypto.timingSafeEqual(receivedSignature, expectedSignature)) {
            return res.status(401).json({
                message: "Invalid webhook signature"
            });
        }

        const event = req.headers["x-github-event"];
        const payload = req.body as PullRequestEvent;

        if (event !== "pull_request") {
            return res.status(200).send("Ignored: Not a relevant PR event");
        }

        if (payload.action !== "opened" && payload.action !== "synchronize") {
            return res.status(200).send("Ignored: Not a relevant PR event");
        }

        const githubRepoId = payload.repository.id.toString();
        const installationId = payload.installation?.id.toString();

        if (!installationId) {
            return res.status(400).json({
                message: "No installation ID"
            });
        }

        const user = await prisma.user.findUnique({
            where: { githubInstallationId: installationId }
        });

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        let repo = await prisma.repository.findUnique({
            where: { githubRepoId }
        });

        if (!repo) {
            repo = await prisma.repository.create({
                data: {
                    githubRepoId,
                    name: payload.repository.name,
                    owner: payload.repository.owner.login,
                    userId: user.id,
                    installationId
                }
            });
        }

        const prNumber = payload.pull_request.number;
        const title = payload.pull_request.title;
        const author = payload.pull_request.user.login;
        const commitSha = payload.pull_request.head.sha;

        const pr = await prisma.pullRequest.upsert({
            where: {
                repoId_prNumber: {
                    repoId: repo.id,
                    prNumber
                }
            },
            update: { title },
            create: {
                prNumber,
                title,
                author,
                commitSha,
                repoId: repo.id
            }
        });

        await prisma.pullRequest.updateMany({
            where: {
                id: pr.id,
                commitSha: { not: commitSha }
            },
            data: {
                commitSha,
                status: "PENDING"
            }
        });

        const current = await prisma.pullRequest.findUnique({
            where: { id: pr.id }
        });

        if (current?.commitSha === commitSha && current.status === "COMPLETED") {
            return res.status(200).json({
                message: "Commit already reviewed"
            });
        }

        await prReviewQueue.add("review-pr", {
            prId: pr.id,
            repoId: repo.id,
            installationId,
            commitSha
        }, {
            jobId: `${pr.id}-${commitSha}`
        });

        console.log(`PR #${prNumber} added to queue`);

        res.status(200).json({
            message: "Webhook received successfully"
        });

    } catch (error) {
        console.log("Webhook error:", error);

        res.status(500).json({
            message: "Internal server error"
        });
    }
});

export default router;

