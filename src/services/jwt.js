'use strict';

const jwt = require('jsonwebtoken');
const { env } = require('../../config/env');

const SESSION_DAYS = 15;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const COOKIE_NAME = 'session';

exports.SESSION_DAYS = SESSION_DAYS;
exports.COOKIE_NAME = COOKIE_NAME;

exports.generateToken = (user) =>
    jwt.sign({ id: user._id.toString(), email: user.email }, env.secretKey, {
        expiresIn: `${SESSION_DAYS}d`,
    });

exports.verifyToken = (token) => jwt.verify(token, env.secretKey);

const cookieOptions = () => ({
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
});

exports.setSessionCookie = (res, token) =>
    res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: SESSION_MS });

exports.clearSessionCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());
