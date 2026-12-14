import { z } from 'zod';
import { createDataReader } from './dataFile';
import { IRulesRepository } from './types';

const markdown = z.string().trim().min(1);

export const rulesRepository: IRulesRepository = {
  getCompanyProfile: createDataReader('rules/company-profile.md', (raw) => markdown.parse(raw)),
  getQuotingRules: createDataReader('rules/quoting-rules.md', (raw) => markdown.parse(raw)),
  getScriptRules: createDataReader('rules/script-rules.md', (raw) => markdown.parse(raw)),
};
