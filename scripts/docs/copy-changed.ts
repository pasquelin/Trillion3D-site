import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, mkdirSync, rmSync, statSync, utimesSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Copies the file `from` to `to` unless `to` already is its copy: same size and same time, to the
 * whole millisecond (a time set from a `Date` keeps no finer one). The copy takes the time of
 * `from`, so what is compiled or served from it stays as fresh as its source. The copy is a clone
 * where the disk can make one: the built site shares its gigabytes of scene caches with their
 * sources instead of holding them twice; elsewhere it is a plain copy. On macOS, Node's
 * `COPYFILE_FICLONE` copies every byte and `COPYFILE_FICLONE_FORCE` fails (`ENOSYS`), so the
 * system's `cp -c` clones there (APFS, `clonefile`), into a fresh file — a clone never lands
 * over an existing one —, falling back on a plain copy itself across disks. Elsewhere Node clones
 * where the disk can (Btrfs, XFS).
 */
export function copyChanged(from: string, to: string): void {
  const source = statSync(from),
    target = statSync(to, { throwIfNoEntry: false })
  if (
    target &&
    target.size === source.size &&
    Math.floor(target.mtimeMs) === Math.floor(source.mtimeMs)
  )
    return
  mkdirSync(dirname(to), { recursive: true })
  if (process.platform === 'darwin') {
    rmSync(to, { force: true })
    execFileSync('cp', ['-c', '-p', from, to])
  } else copyFileSync(from, to, constants.COPYFILE_FICLONE)
  utimesSync(to, source.atime, source.mtime)
}
