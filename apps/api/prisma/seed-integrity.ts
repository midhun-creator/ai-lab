import type { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Demo data for the similarity check (Integrity): CHE602 (t.rahul) gets ten submissions for
 * "Queue using two stacks", including an exact copy, renamed copies, a partial copy, a second
 * copied pair and one that is only the starter code; and four answers to "Infix to postfix by
 * hand", two of them the same text. Skipped when the experiment already has submissions.
 */

const STARTER = 'inbox, outbox = [], []\n';

const ORIGINAL = `inbox, outbox = [], []

def enqueue(value):
    inbox.append(value)

def dequeue():
    if not outbox:
        while inbox:
            outbox.append(inbox.pop())
    if not outbox:
        return "Empty"
    return outbox.pop()

def size():
    return len(inbox) + len(outbox)

for line in open(0):
    parts = line.split()
    if parts[0] == "enqueue":
        enqueue(int(parts[1]))
    elif parts[0] == "dequeue":
        print(dequeue())
    elif parts[0] == "size":
        print(size())
`;

/** Comments and blank lines added; code untouched. */
const EXACT = `inbox, outbox = [], []

# push onto the input stack
def enqueue(value):
    inbox.append(value)


def dequeue():
    # refill the output stack only when it is empty
    if not outbox:
        while inbox:
            outbox.append(inbox.pop())
    if not outbox:
        return "Empty"
    return outbox.pop()

def size():
    return len(inbox) + len(outbox)   # both stacks together

for line in open(0):
    parts = line.split()
    if parts[0] == "enqueue":
        enqueue(int(parts[1]))
    elif parts[0] == "dequeue":
        print(dequeue())
    elif parts[0] == "size":
        print(size())
`;

/** Every name and message changed. */
const RENAMED = `inbox, outbox = [], []

def push_item(x):
    inbox.append(x)

def pop_item():
    if not outbox:
        while inbox:
            outbox.append(inbox.pop())
    if not outbox:
        return "Queue is empty"
    return outbox.pop()

def count():
    return len(inbox) + len(outbox)

for row in open(0):
    words = row.split()
    if words[0] == "enqueue":
        push_item(int(words[1]))
    elif words[0] == "dequeue":
        print(pop_item())
    elif words[0] == "size":
        print(count())
`;

/** Renamed differently, functions in another order. */
const REORDERED = `inbox, outbox = [], []

def total():
    return len(inbox) + len(outbox)

def put(item):
    inbox.append(item)

def take():
    if not outbox:
        while inbox:
            outbox.append(inbox.pop())
    if not outbox:
        return "EMPTY"
    return outbox.pop()

for cmd in open(0):
    tokens = cmd.split()
    if tokens[0] == "enqueue":
        put(int(tokens[1]))
    elif tokens[0] == "dequeue":
        print(take())
    elif tokens[0] == "size":
        print(total())
`;

/** The two-stack logic is copied; the input handling is the student's own. */
const PARTIAL = `inbox, outbox = [], []

def enqueue(v):
    inbox.append(v)

def dequeue():
    if not outbox:
        while inbox:
            outbox.append(inbox.pop())
    if not outbox:
        return "Empty"
    return outbox.pop()

import sys
commands = sys.stdin.read().strip().splitlines()
results = []
for c in commands:
    name, *rest = c.split()
    match name:
        case "enqueue":
            enqueue(int(rest[0]))
        case "dequeue":
            results.append(str(dequeue()))
        case "size":
            results.append(str(len(inbox) + len(outbox)))
print("\\n".join(results))
`;

const OWN_CLASS = `inbox, outbox = [], []

class TwoStackQueue:
    def __init__(self):
        self.front = []
        self.back = []

    def add(self, value):
        self.back.append(value)

    def remove(self):
        if len(self.front) == 0:
            self.front = self.back[::-1]
            self.back = []
        return self.front.pop() if self.front else "Empty"

    def __len__(self):
        return len(self.front) + len(self.back)

q = TwoStackQueue()
while True:
    try:
        op = input().split()
    except EOFError:
        break
    if op[0] == "enqueue":
        q.add(int(op[1]))
    elif op[0] == "dequeue":
        print(q.remove())
    else:
        print(len(q))
`;

/** A copy of OWN_CLASS with new names: a second, separate copied pair. */
const CLASS_COPY = `inbox, outbox = [], []

class Queue2:
    def __init__(self):
        self.out_side = []
        self.in_side = []

    def insert(self, item):
        self.in_side.append(item)

    def delete(self):
        if len(self.out_side) == 0:
            self.out_side = self.in_side[::-1]
            self.in_side = []
        return self.out_side.pop() if self.out_side else "Nothing"

    def __len__(self):
        return len(self.out_side) + len(self.in_side)

qq = Queue2()
while True:
    try:
        parts = input().split()
    except EOFError:
        break
    if parts[0] == "enqueue":
        qq.insert(int(parts[1]))
    elif parts[0] == "dequeue":
        print(qq.delete())
    else:
        print(len(qq))
`;

const OWN_DEQUE = `inbox, outbox = [], []
import sys

def move():
    while inbox:
        outbox.append(inbox.pop())

data = [l.split() for l in sys.stdin if l.strip()]
for cmd in data:
    if cmd[0] == "size":
        print(len(inbox) + len(outbox))
        continue
    if cmd[0] == "enqueue":
        inbox.append(int(cmd[1]))
        continue
    if not outbox:
        move()
    print(outbox.pop() if outbox else "Empty")
`;

const ONLY_STARTER = `inbox, outbox = [], []
print("Empty")
`;

const SAMPLES = [
  ORIGINAL,
  EXACT,
  RENAMED,
  REORDERED,
  PARTIAL,
  OWN_CLASS,
  CLASS_COPY,
  OWN_DEQUE,
  ONLY_STARTER,
];

const ESSAY =
  'Scan the infix expression from left to right. Operands go straight to the output. An opening bracket is pushed onto the stack. For a closing bracket, pop operators to the output until the matching opening bracket, then discard both. For an operator, pop operators of higher or equal precedence to the output, then push the new one. At the end, pop everything left on the stack to the output. For A + B * C the output is A B C * +.';
const ANSWERS = [
  ESSAY,
  ESSAY.replace('Scan the infix expression', 'We scan the infix expression'),
  'Use a stack for operators. Read each symbol: letters are written out at once, while operators wait on the stack until an operator with lower precedence or a closing bracket arrives. Brackets group sub-expressions. Worked example: (A + B) * C becomes A B + C *, because the bracket forces the addition first.',
  'Postfix puts every operator after its operands, so no brackets are needed. I convert by building the expression tree and reading it in post-order: left subtree, right subtree, then the root. For A * (B - C) the tree has * at the root, so the postfix is A B C - *.',
];

export async function seedIntegrity(prisma: PrismaClient) {
  const exp = await prisma.experiment.findFirst({
    where: { activity: { title: 'Queue using two stacks', course: { code: 'CHE602' } } },
    include: { activity: { select: { courseId: true } } },
  });
  if (!exp) return console.log('Integrity demo: CHE602 not found; skipped.');
  if (exp.starterCode !== STARTER)
    console.log('Integrity demo: starter code differs from the samples.');
  if ((await prisma.labSubmission.count({ where: { experimentId: exp.activityId } })) > 0) {
    return console.log('Integrity demo already present; skipped.');
  }
  const students = await prisma.courseEnrolment.findMany({
    where: { courseId: exp.activity.courseId, status: 'ACTIVE' },
    orderBy: { user: { username: 'asc' } },
    select: { userId: true },
  });
  // Leave the demo student (first by name in the main seed) out: their own lab view stays as it was.
  const pool = students.map((s) => s.userId).slice(1);
  const now = Date.now();
  for (const [i, code] of SAMPLES.entries()) {
    const studentId = pool[i];
    if (!studentId) break;
    const submittedAt = new Date(now - (SAMPLES.length - i) * 36e5);
    await prisma.codeWork.upsert({
      where: { experimentId_studentId: { experimentId: exp.activityId, studentId } },
      update: {},
      create: {
        experimentId: exp.activityId,
        studentId,
        code,
        status: 'PASSED',
        submittedCode: code,
        submittedAt,
      },
    });
    await prisma.labSubmission.create({
      data: {
        experimentId: exp.activityId,
        studentId,
        status: 'SUBMITTED',
        currentVersionNo: 1,
        versions: { create: { versionNo: 1, code, submittedAt } },
      },
    });
  }

  const assignment = await prisma.assignment.findFirst({
    where: { activity: { title: 'Infix to postfix by hand', course: { code: 'CHE602' } } },
  });
  if (assignment) {
    for (const [i, textBody] of ANSWERS.entries()) {
      const studentId = pool[i];
      if (!studentId) break;
      const exists = await prisma.submission.findUnique({
        where: { assignmentId_studentId: { assignmentId: assignment.activityId, studentId } },
      });
      if (exists) continue;
      const submittedAt = new Date(now - (ANSWERS.length - i) * 36e5);
      await prisma.submission.create({
        data: {
          assignmentId: assignment.activityId,
          studentId,
          status: 'SUBMITTED',
          currentVersionNo: 1,
          lastSubmittedAt: submittedAt,
          versions: { create: { versionNo: 1, textBody, submittedAt } },
        },
      });
    }
  }
  console.log(`Integrity demo: ${Math.min(SAMPLES.length, pool.length)} lab submissions added.`);
}
