'use strict'

/** 在离开当前设备前移除与做饭无关的联系信息及凭据，保留食材、数量和忌口。 */
function redactPrivateText(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[邮箱已隐藏]')
    .replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, '[证件号已隐藏]')
    .replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, '[手机号已隐藏]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[凭据已隐藏]')
    .replace(/\bBearer\s+[A-Za-z0-9._~-]{8,}/gi, '[凭据已隐藏]')
}

module.exports = { redactPrivateText }
