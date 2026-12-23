/* Moves the wall clock of one process, and only the wall clock.
 *
 * Preloaded into workerd, so that Date.now() in the built Worker and the time
 * SQLite reads inside D1 are the same moved clock. Monotonic clocks stay real:
 * timers and timeouts still take the time they take.
 *
 * SWITCH_KEY_CLOCK names a file of three little-endian 64-bit values which the
 * runner rewrites whenever it moves time:
 *   real base (ns), moved base (ns), rate in millionths
 * moved = moved base + (real - real base) * rate / 1e6
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

static volatile int64_t *control;

__attribute__((constructor)) static void open_control(void) {
  const char *path = getenv("SWITCH_KEY_CLOCK");
  int file = path ? open(path, O_RDONLY) : -1;
  if (file < 0) _exit(97); /* never run on the real clock by accident */
  void *page = mmap(0, 24, PROT_READ, MAP_SHARED, file, 0);
  if (page == MAP_FAILED) _exit(98);
  control = page;
  close(file);
}

static int64_t moved_now(void) {
  struct timespec real;
  syscall(SYS_clock_gettime, CLOCK_REALTIME, &real);
  int64_t now = (int64_t)real.tv_sec * 1000000000LL + real.tv_nsec;
  if (!control) return now;
  return control[1] + (int64_t)((__int128)(now - control[0]) * control[2] / 1000000);
}

int clock_gettime(clockid_t id, struct timespec *out) {
  if (id != CLOCK_REALTIME && id != CLOCK_REALTIME_COARSE)
    return (int)syscall(SYS_clock_gettime, id, out);
  int64_t now = moved_now();
  out->tv_sec = now / 1000000000LL;
  out->tv_nsec = now % 1000000000LL;
  return 0;
}

int gettimeofday(struct timeval *restrict out, void *restrict zone) {
  (void)zone;
  int64_t now = moved_now();
  out->tv_sec = now / 1000000000LL;
  out->tv_usec = (now % 1000000000LL) / 1000;
  return 0;
}

time_t time(time_t *out) {
  time_t now = moved_now() / 1000000000LL;
  if (out) *out = now;
  return now;
}
