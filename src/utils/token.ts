import { type Response } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { prisma } from "../db";
import "dotenv/config";

const JWT_SECRET = process.env.JWT_SECRET as string;

export const generateAndSetTokens = async (userId: string, res: Response) => {

    // 1. Generate Access Token (15 mins)
    const accessToken = jwt.sign({
        userId
    }, JWT_SECRET, {
        expiresIn: "15m"
    });

    // 2. Generate Refresh Token (30 days)
    const refreshToken = crypto.randomBytes(40).toString("hex");
    // crypto.randomBytes(40) creates raw binary data. .toString("hex") turns it into a readable 80-character string (like a1b2c3...) that we can safely put in a cookie.
    const hashedRefreshToken = crypto.createHash("sha256").update(refreshToken).digest("hex");

    // 3. Save to Database
    await prisma.tokens.create({
        data: {
            userId,
            refreshToken: hashedRefreshToken,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
    });

    // 4. Set Cookies (Production Security Flags applied to BOTH)
    const isProd = process.env.NODE_ENV === "production";

    res.cookie("accessToken", accessToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        maxAge: 15 * 60 * 1000
    });

    res.cookie("refreshToken", refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        maxAge: 30 * 24 * 60 * 60 * 1000
    });

    // Return them in case you need them for logging or response body
    return { accessToken, refreshToken };
};

