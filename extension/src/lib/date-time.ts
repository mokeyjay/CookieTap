/** 本地时间文本 YYYY-MM-DDTHH:mm，空字符串表示未设置。 */
export type LocalDateTime = string

const pad = (value: number) => String(value).padStart(2, '0')

export const toLocalDateTime = (date: Date): LocalDateTime =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`

/** 换成另一天，保留已选的时间；尚未选择时使用默认时间。 */
export const withDay = (value: LocalDateTime, day: Date, defaultTime: string): LocalDateTime =>
  toLocalDateTime(day).slice(0, 11) + (value.slice(11) || defaultTime)
