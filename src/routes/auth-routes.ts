import { Router } from "express";
import { prisma } from "../db";
import argon2 from "argon2";
import { z } from "zod";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { Prisma } from "../../generated/prisma/client";
import { authMiddleware } from "../middleware/auth";
import passport from "../passport";
import rateLimit from "express-rate-limit";
import { generateAndSetTokens } from "../utils/token";
import { Octokit } from "@octokit/rest";
import { decryptToken } from "../utils/encryption";
import { createOAuthState, verifyOAuthState } from "../middleware/oauth-state";

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing in .env file!");
}

const DUMMY_HASH = "$argon2id$v=19$m=65536,p=4,t=3$c29tZXNhbHQ$RdescudvJCsgt3ub+b+dWRWJTmaaJOb";

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: "Too many login attempts. Please try again after 15 minutes."
});

const signupSchema = z.object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    email: z.email("Invalid email format"),
    password: z.string().min(8, "Password must be at least 8 characters")
});

const signinSchema = z.object({
    email: z.email("Invalid email format"),
    password: z.string().min(8, "Password must be at least 8 characters")
});

router.post("/signup", authLimiter, async (req, res) => {
    try {
        const parsed = signupSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({ errors: parsed.error.issues });
        }

        const { name, email, password } = parsed.data;

        const existingUser = await prisma.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            return res.status(409).json({
                message: "User with this email already exists"
            });
        }

        const hashedPassword = await argon2.hash(password);

        const user = await prisma.user.create({
            data: {
                name,
                email,
                password: hashedPassword
            }
        });

        await generateAndSetTokens(user.id, res);

        res.status(201).json({
            message: "User signed up successfully",
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });

    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            return res.status(409).json({
                message: "A user with this email already exists."
            });
        }

        console.log(error);
        res.status(500).json({ message: "internal server error" });
    }
});

router.post("/signin", authLimiter, async (req, res) => {
    try {
        const parsed = signinSchema.safeParse(req.body);

        if (!parsed.success) {
            return res.status(400).json({ error: parsed.error.issues });
        }

        const { email, password } = parsed.data;

        const user = await prisma.user.findUnique({
            where: { email }
        });

        const hash = user?.password || DUMMY_HASH;
        const isValidPassword = await argon2.verify(hash, password);

        if (!user || !user.password || !isValidPassword) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        await generateAndSetTokens(user.id, res);

        res.status(201).json({
            message: "User logged in successfully",
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });

    } catch (error) {
        console.log(error);
        res.status(500).json({ message: "Internal server error" });
    }
});

router.post("/logout", async (req, res) => {
    try {
        const refreshToken = req.cookies.refreshToken;

        if (refreshToken) {
            const hash = crypto.createHash("sha256")
                .update(refreshToken)
                .digest("hex");

            await prisma.tokens.deleteMany({
                where: { refreshToken: hash }
            });
        }

        res.clearCookie("accessToken");
        res.clearCookie("refreshToken");

        res.status(200).json({ message: "Logged out successfully" });

    } catch (error) {
        console.log(error);
        res.status(500).json({ message: "Internal server error" });
    }
});

router.post("/refresh", async (req, res) => {
    try {
        const refreshToken = req.cookies.refreshToken;

        if (!refreshToken) {
            return res.status(401).json({
                message: "No refresh token provided"
            });
        }

        const hash = crypto.createHash("sha256")
            .update(refreshToken)
            .digest("hex");

        const savedToken = await prisma.tokens.findUnique({
            where: { refreshToken: hash }
        });

        if (!savedToken || !savedToken.isValid || savedToken.expiresAt < new Date()) {
            return res.status(401).json({
                message: "Invalid or expired refresh token"
            });
        }

        const accessToken = jwt.sign(
            { userId: savedToken.userId },
            JWT_SECRET,
            { expiresIn: "15m" }
        );

        res.cookie("accessToken", accessToken, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            maxAge: 15 * 60 * 1000
        });

        res.status(200).json({
            message: "Token refreshed successfully"
        });

    } catch (error) {
        console.log(error);
        res.status(500).json({ message: "Internal server error" });
    }
});

router.get("/me", authMiddleware, async (req, res) => {
    res.json("dashboard");
});

router.get("/github", (req, res, next) => {
    const state = createOAuthState("github", res);

    passport.authenticate("github", {
        scope: ["user:email", "repo"],
        state,
        session: false
    })(req, res, next);
});

router.get(
    "/github/callback",
    verifyOAuthState("github"),
    passport.authenticate("github", {
        session: false,
        failureRedirect: "http://localhost:3001/login?error=github_login_failed"
    }),
    async (req: any, res) => {
        try {
            const user = req.user;

            if (!user) {
                throw new Error("Unauthorized");
            }

            await generateAndSetTokens(user.id, res);

            res.status(200).json({
                message: "Logged in with GitHub successfully!",
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email
                }
            });

        } catch (error) {
            console.log(error);
            res.status(500).json({
                message: "Internal server error during GitHub auth"
            });
        }
    }
);

router.get("/google", (req, res, next) => {
    const state = createOAuthState("google", res);

    passport.authenticate("google", {
        scope: ["profile", "email"],
        state,
        session: false
    })(req, res, next);
});

router.get(
    "/google/callback",
    verifyOAuthState("google"),
    passport.authenticate("google", {
        session: false,
        failureRedirect: "http://localhost:3001/login?error=google_login_failed"
    }),
    async (req: any, res) => {
        try {
            const user = req.user;

            if (!user) {
                throw new Error("Unauthorized");
            }

            await generateAndSetTokens(user.id, res);

            res.status(200).json({
                message: "Logged in with Google successfully!",
                user: {
                    userId: user.id,
                    name: user.name,
                    email: user.email
                }
            });

        } catch (error) {
            console.log(error);
            res.status(500).json({ message: "Internal Server error" });
        }
    }
);

router.get("/github/install", authMiddleware, async (req, res) => {
    const state = crypto.randomBytes(20).toString("hex");

    res.cookie("github_install_state", state, {
        httpOnly: true,
        maxAge: 10 * 60 * 1000
    });

    res.redirect(`https://github.com/apps/vett-bot/installations/new?state=${state}`);
});

router.get("/github/setup", authMiddleware, async (req: any, res) => {
    try {
        const rawId = req.query.installation_id;
        const githubState = req.query.state;
        const cookieState = req.cookies.github_install_state;

        if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) {
            return res.status(400).json({
                message: "Invalid installation ID"
            });
        }

        const installationId = Number(rawId);

        if (typeof githubState !== "string" || !cookieState || githubState !== cookieState) {
            return res.status(403).json({
                message: "Invalid state parameter"
            });
        }

        const user = await prisma.user.findUnique({
            where: { id: req.userId },
            select: { githubAccessTokenEncrypted: true }
        });

        if (!user?.githubAccessTokenEncrypted) {
            return res.status(403).json({
                message: "Please reconnect your GitHub account to verify installation."
            });
        }

        const githubToken = decryptToken(user.githubAccessTokenEncrypted);
        const octokit = new Octokit({ auth: githubToken });

        let verified = false;
        let page = 1;

        while (!verified) {
            const { data } = await octokit.request("GET /user/installations", {
                per_page: 100,
                page
            });

            verified = data.installations.some(
                installation => installation.id === installationId
            );

            if (verified || data.installations.length < 100) {
                break;
            }

            page++;
        }

        if (!verified) {
            return res.status(403).json({
                message: "This installation does not belong to your GitHub account."
            });
        }

        await prisma.user.update({
            where: { id: req.userId },
            data: { githubInstallationId: String(installationId) }
        });

        res.clearCookie("github_install_state");

        res.status(200).json({
            message: "GitHub App installation verified and linked successfully"
        });

    } catch (error) {
        console.log(error);
        res.status(500).json({
            message: "Unable to verify GitHub installation"
        });
    }
});

export default router;

