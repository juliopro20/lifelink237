import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthService } from './auth.service';

const authService = new AuthService();

const step1Schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  region: z.string().min(2),
  consentLaw2010_013: z.literal(true),
  bloodGroup: z.string().optional(),
});

const confirmSchema = z.object({
  email: z.string().email(),
  code: z.string().min(4),
});

const step2Schema = z.object({
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  biologicalSex: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  bloodGroup: z.string().optional(),
  weightKg: z.number().positive().default(60),
  lastDonationDaysAgo: z.number().int().min(0).optional(),
  nationalIdHash: z.string().min(8),
  cniFrontKey: z.string().min(1).optional(),
  cniBackKey: z.string().min(1).optional(),
  consentLaw2010_013: z.boolean(),
  medicalChecklist: z
    .object({
      noRecentFeverOrAntimalarial28d: z.boolean(),
      weightAtLeast50KgAndNoMajorSurgery6m: z.boolean(),
      noTattoosPiercingsScarification6m: z.boolean(),
      noChronicHepBCOrUncontrolledHypertension: z.boolean(),
    })
    .optional(),
  selfReportedFlags: z.array(z.string()).optional(),
  locale: z.enum(['en', 'fr']).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  expectedRole: z
    .enum(['HOSPITAL', 'CLINIC', 'COURIER', 'DONOR', 'ADMIN'])
    .optional(),
  rememberWorkstation: z.boolean().optional(),
});

export const authController = {
  async registerStep1(req: Request, res: Response) {
    const parsed = step1Schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const out = await authService.registerDonorStep1(parsed.data);
      return res.status(201).json({ nextStep: 'CONFIRM_OTP', ...out });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'Registration failed' });
    }
  },

  async confirmRegistration(req: Request, res: Response) {
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      await authService.confirmDonorOtp(parsed.data.email, parsed.data.code);
      return res.json({ confirmed: true, nextStep: 'STEP2_AI_VALIDATION' });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message ?? 'OTP confirmation failed' });
    }
  },

  async validateStep2(req: Request, res: Response) {
    const parsed = step2Schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const user = req.user!;
    const validation = await authService.validateDonorStep2(
      user.sub,
      user.email ?? '',
      parsed.data
    );
    return res.json({ userSub: user.sub, validation });
  },

  async login(req: Request, res: Response) {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    try {
      const tokens = await authService.login(parsed.data.email, parsed.data.password);
      return res.json({
        tokens,
        rememberWorkstation: Boolean(parsed.data.rememberWorkstation),
      });
    } catch (err: any) {
      return res.status(401).json({ error: err?.message ?? 'Invalid credentials' });
    }
  },

  async refresh(req: Request, res: Response) {
    const refreshToken = req.body?.refreshToken;
    if (!refreshToken || typeof refreshToken !== 'string') {
      return res.status(400).json({ error: 'refreshToken is required' });
    }
    try {
      const tokens = await authService.refresh(refreshToken);
      return res.json({ tokens });
    } catch (err: any) {
      return res.status(401).json({ error: err?.message ?? 'Token refresh failed' });
    }
  },

  async me(req: Request, res: Response) {
    return res.json({ user: req.user });
  },
};