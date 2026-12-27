export function loggerOptions(config, stream) {
  return {
    level: config.LOG_LEVEL,
    stream,
    base: { service: 'bfsi-intelligence' },
    redact: ['req.headers.authorization', 'req.headers.cookie', 'password', 'token'],
    serializers: {
      req: req => ({ method: req.method }),
      res: res => ({ statusCode: res.statusCode })
    }
  }
}
