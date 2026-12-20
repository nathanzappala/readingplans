import { readFile } from 'node:fs/promises';

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

export async function loadConfig(filePath) {
  let source;

  try {
    source = await readFile(filePath, 'utf8');
  } catch (error) {
    throw new ConfigError(`Unable to read config file ${filePath}: ${error.message}`);
  }

  let config;

  try {
    config = JSON.parse(source);
  } catch (error) {
    throw new ConfigError(`Config file ${filePath} is not valid JSON: ${error.message}`);
  }

  const sundayMessages = config?.messages?.sunday;
  const missingMessages = config?.messages?.missing;

  for (const language of ['it', 'en']) {
    if (typeof sundayMessages?.[language] !== 'string' || sundayMessages[language].trim() === '') {
      throw new ConfigError(`config.json: messages.sunday.${language} must be a non-empty string.`);
    }

    if (typeof missingMessages?.[language] !== 'string' || missingMessages[language].trim() === '') {
      throw new ConfigError(`config.json: messages.missing.${language} must be a non-empty string.`);
    }
  }

  if (typeof config?.block?.labelIt !== 'string' || config.block.labelIt.trim() === '') {
    throw new ConfigError('config.json: block.labelIt must be a non-empty string.');
  }

  if (typeof config?.block?.labelEn !== 'string' || config.block.labelEn.trim() === '') {
    throw new ConfigError('config.json: block.labelEn must be a non-empty string.');
  }

  return config;
}
