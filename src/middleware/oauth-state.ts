import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

type Provider = "github" | "google";

const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/api/auth"
};

export function createOAuthState(provider: Provider, res: Response) {
    const state = randomBytes(32).toString("hex");

    res.cookie(`${provider}_oauth_state`, state, {
        ...cookieOptions,
        maxAge: 10 * 60 * 1000
    });

    return state;
}

export function verifyOAuthState(provider: Provider) {
    return (req: Request, res: Response, next: NextFunction) => {
        const cookieName = `${provider}_oauth_state`;

        const cookieState = req.cookies?.[cookieName];
        const queryState = req.query.state;

        res.clearCookie(cookieName, cookieOptions);

        if (typeof cookieState !== "string" || typeof queryState !== "string") {
            return res.status(403).json({
                message: "Invalid or expired OAuth state"
            });
        }

        const stateFormat = /^[a-f0-9]{64}$/;

        if (!stateFormat.test(cookieState) || !stateFormat.test(queryState)) {
            return res.status(403).json({
                message: "Invalid or expired OAuth state"
            });
        }

        const expected = Buffer.from(cookieState, "hex");
        const received = Buffer.from(queryState, "hex");

        if (!timingSafeEqual(expected, received)) {
            return res.status(403).json({
                message: "Invalid or expired OAuth state"
            });
        }

        next();
    };
}