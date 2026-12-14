import { Injectable } from '@nestjs/common';
import { ErrorCode, type FileRef, type FilePurpose, MAX_PDF_BYTES } from '@ailab/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { RequestMeta } from '../common/decorators.js';
import type { Principal } from '../iam/principal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';

const PURPOSE = {
  question: 'ASSIGNMENT_QUESTION',
  submission: 'SUBMISSION',
  note: 'NOTE',
  paper: 'QUESTION_PAPER',
} as const;
/** Who may upload each kind of file. */
const UPLOADER = {
  question: 'TEACHER',
  submission: 'STUDENT',
  note: 'TEACHER',
  paper: 'TEACHER',
} as const;

/** A name safe to store and show: no path, no control characters, ends in .pdf. */
export function cleanFilename(raw: string | undefined): string {
  let name = (raw ?? '').trim();
  try {
    name = decodeURIComponent(name);
  } catch {
    // keep the raw value
  }
  name = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\p{Cc}"<>|?*:]/gu, '')
    .trim()
    .slice(0, 120);
  if (!name) name = 'document.pdf';
  if (!/\.pdf$/i.test(name)) name = `${name.replace(/\.+$/, '')}.pdf`;
  return name;
}

export const fileRef = (f: { id: string; filename: string; sizeBytes: number }): FileRef => ({
  id: f.id,
  filename: f.filename,
  sizeBytes: f.sizeBytes,
});

/**
 * Uploaded PDFs: assignment questions, notes and scanned question papers from teachers, and
 * submitted work from students. Files are checked (real PDF, size), stored privately, and
 * handed back only to people entitled to them: the uploader, staff of the course, and
 * enrolled students once the item is published. Anyone else gets "not found".
 */
@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async uploadPdf(
    p: Principal,
    purpose: FilePurpose,
    rawName: string | undefined,
    body: unknown,
    meta: RequestMeta,
  ): Promise<FileRef> {
    if (!p.roles.some((r) => r.role === UPLOADER[purpose])) {
      throw AppError.forbidden(
        UPLOADER[purpose] === 'TEACHER'
          ? 'Only teachers can upload course files.'
          : 'Only students can upload submissions.',
      );
    }
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new AppError(ErrorCode.BAD_REQUEST, 'Choose a PDF file to upload.');
    }
    if (body.length > MAX_PDF_BYTES) {
      throw new AppError(ErrorCode.PAYLOAD_TOO_LARGE, 'PDFs can be up to 10 MB.');
    }
    // The type the browser claims is not enough: a PDF starts with "%PDF-".
    if (body.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw AppError.validation(
        [{ path: 'file', code: 'invalid_type', message: 'This file is not a PDF.' }],
        'This file is not a PDF.',
      );
    }

    const filename = cleanFilename(rawName);
    const month = new Date().toISOString().slice(0, 7);
    const key = `${purpose}/${month}/${randomUUID()}.pdf`;
    await this.storage.put(key, body, 'application/pdf');
    const file = await this.prisma.storedFile.create({
      data: {
        purpose: PURPOSE[purpose],
        storageKey: key,
        filename,
        contentType: 'application/pdf',
        sizeBytes: body.length,
        sha256: createHash('sha256').update(body).digest('hex'),
        uploadedById: p.userId,
      },
    });
    await this.audit.record({
      institutionId: p.institutionId,
      actorId: p.userId,
      action: 'file.uploaded',
      entityType: 'stored_file',
      entityId: file.id,
      after: { purpose: file.purpose, sizeBytes: file.sizeBytes },
      ip: meta.ip,
      traceId: meta.traceId,
    });
    return fileRef(file);
  }

  /** The file and its bytes, if the caller may see it. */
  async read(p: Principal, id: string) {
    const file = await this.prisma.storedFile.findUnique({
      where: { id },
      include: {
        assignments: { select: { activity: { select: { courseId: true, status: true } } } },
        resources: {
          select: {
            activity: {
              select: { courseId: true, status: true, section: { select: { status: true } } },
            },
          },
        },
        questionPapers: { select: { courseId: true, status: true } },
        submissionVersions: {
          select: {
            submission: {
              select: {
                studentId: true,
                assignment: { select: { activity: { select: { courseId: true } } } },
              },
            },
          },
        },
      },
    });
    if (!file || !(await this.mayRead(p.userId, file))) throw AppError.notFound('File');
    return { file, body: await this.storage.get(file.storageKey) };
  }

  private async mayRead(
    userId: string,
    file: {
      uploadedById: string;
      assignments: { activity: { courseId: string; status: string } }[];
      resources: { activity: { courseId: string; status: string; section: { status: string } } }[];
      questionPapers: { courseId: string; status: string }[];
      submissionVersions: {
        submission: { studentId: string; assignment: { activity: { courseId: string } } };
      }[];
    },
  ): Promise<boolean> {
    if (file.uploadedById === userId) return true;
    if (file.submissionVersions.some((v) => v.submission.studentId === userId)) return true;

    const staffCourses = [
      ...file.assignments.map((a) => a.activity.courseId),
      ...file.resources.map((r) => r.activity.courseId),
      ...file.questionPapers.map((q) => q.courseId),
      ...file.submissionVersions.map((v) => v.submission.assignment.activity.courseId),
    ];
    if (
      staffCourses.length &&
      (await this.prisma.courseStaff.count({
        where: { userId, courseId: { in: staffCourses } },
      }))
    ) {
      return true;
    }

    // Students see what is published in a published course they take: an assignment's
    // questions, PDF notes in a published module, and published question papers.
    const published = [
      ...file.assignments
        .filter((a) => a.activity.status === 'PUBLISHED')
        .map((a) => a.activity.courseId),
      ...file.resources
        .filter(
          (r) => r.activity.status === 'PUBLISHED' && r.activity.section.status === 'PUBLISHED',
        )
        .map((r) => r.activity.courseId),
      ...file.questionPapers.filter((q) => q.status === 'PUBLISHED').map((q) => q.courseId),
    ];
    return (
      published.length > 0 &&
      (await this.prisma.courseEnrolment.count({
        where: {
          userId,
          courseId: { in: published },
          status: 'ACTIVE',
          course: { status: 'PUBLISHED' },
        },
      })) > 0
    );
  }
}
