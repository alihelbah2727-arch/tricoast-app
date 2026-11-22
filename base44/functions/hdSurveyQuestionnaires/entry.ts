/**
 * POST /api/v1/home-depot/survey-questionnaires
 * Interface: MI_SurveyQuestionnaireSAM_oa_OB (Inbound)
 *
 * Receives XML survey questionnaire payloads from Home Depot.
 * Creates/updates HDSurveyQuestion records, preserving version history.
 */

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  parseXml, validateApiKey, checkRateLimit, getSourceIp, getIdempotencyKey,
  safeGet, buildSurveyAck, buildErrorAck
} from '../../shared/hdXmlUtils.ts';

const INTERFACE = 'MI_SurveyQuestionnaireSAM_oa_OB';

Deno.serve(async (req) => {
  const startMs = Date.now();
  const base44 = createClientFromRequest(req);
  const sourceIp = getSourceIp(req);
  let logId: string | null = null;
  let rawXml = '';

  if (req.method !== 'POST') {
    return new Response(buildErrorAck(INTERFACE, 'Method not allowed'), {
      status: 405, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const auth = validateApiKey(req);
  if (!auth.ok) {
    return new Response(buildErrorAck(INTERFACE, auth.error!), {
      status: 401, headers: { 'Content-Type': 'application/xml' }
    });
  }

  const rateCheck = checkRateLimit(sourceIp);
  if (!rateCheck.ok) {
    return new Response(buildErrorAck(INTERFACE, rateCheck.error!), {
      status: 429, headers: { 'Content-Type': 'application/xml' }
    });
  }

  try {
    rawXml = await req.text();
    if (!rawXml?.trim()) throw new Error('Empty request body');

    let parsed: any;
    try {
      parsed = parseXml(rawXml);
    } catch (e) {
      return new Response(buildErrorAck(INTERFACE, `Invalid XML: ${(e as Error).message}`), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    // Navigate payload
    const root = parsed['MI_SurveyQuestionnaireSAM_oa_OB'] || parsed['SurveyQuestionnaire'] || parsed;
    const header = root['Header'] || root['header'] || {};
    const body = root['Body'] || root['body'] || root;

    const idempotencyKey = getIdempotencyKey(req, `survey-${Date.now()}`);

    // Initial log
    const logEntry = await base44.asServiceRole.entities.HDIntegrationLog.create({
      interface_name: INTERFACE,
      direction: 'Inbound',
      processing_status: 'Received',
      raw_xml: rawXml.substring(0, 16000),
      parsed_json: JSON.stringify(parsed).substring(0, 8000),
      source_ip: sourceIp,
      idempotency_key: idempotencyKey,
    });
    logId = logEntry.id;

    // Extract questions — support both array and single
    let rawQuestions = body['Question'] || body['Questions']?.['Question'] || [];
    if (!Array.isArray(rawQuestions)) rawQuestions = [rawQuestions];

    if (rawQuestions.length === 0) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 400,
        error_message: 'No Question elements found in payload',
        duration_ms: Date.now() - startMs,
      });
      return new Response(buildErrorAck(INTERFACE, 'No Question elements found'), {
        status: 400, headers: { 'Content-Type': 'application/xml' }
      });
    }

    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, { processing_status: 'Validated' });

    let processedCount = 0;
    const errors: string[] = [];

    for (const q of rawQuestions) {
      try {
        const hdQuestionId = safeGet(q, 'QuestionID') || safeGet(q, 'HDQuestionID');
        const questionText = safeGet(q, 'QuestionText') || safeGet(q, 'Text');
        const questionType = safeGet(q, 'QuestionType') || safeGet(q, 'Type') || 'Text';

        if (!hdQuestionId || !questionText) {
          errors.push(`Skipped question: missing QuestionID or QuestionText`);
          continue;
        }

        // Extract answers
        let rawAnswers = q['Answer'] || q['Answers']?.['Answer'] || [];
        if (!Array.isArray(rawAnswers)) rawAnswers = rawAnswers ? [rawAnswers] : [];

        const answers = rawAnswers.map((a: any) => ({
          hd_answer_id: safeGet(a, 'AnswerID') || safeGet(a, 'HDAnswerID'),
          answer_text: safeGet(a, 'AnswerText') || safeGet(a, 'Text'),
          is_active: safeGet(a, 'IsActive')?.toUpperCase() !== 'FALSE',
        })).filter((a: any) => a.hd_answer_id && a.answer_text);

        // Check if question already exists
        const existing = await base44.asServiceRole.entities.HDSurveyQuestion.filter({ hd_question_id: hdQuestionId });

        if (existing.length > 0) {
          const current = existing[0];
          const textChanged = current.question_text !== questionText;

          const updates: Record<string, any> = { answers, is_active: true };

          if (textChanged) {
            // Preserve version history
            const prevVersions = current.previous_versions || [];
            prevVersions.push({
              question_text: current.question_text,
              version: current.version || 1,
              changed_at: new Date().toISOString(),
            });
            updates.question_text = questionText;
            updates.version = (current.version || 1) + 1;
            updates.previous_versions = prevVersions;
            console.log(`[${INTERFACE}] Question ${hdQuestionId} text changed — version bumped to ${updates.version}`);
          }

          await base44.asServiceRole.entities.HDSurveyQuestion.update(current.id, updates);
        } else {
          await base44.asServiceRole.entities.HDSurveyQuestion.create({
            hd_question_id: hdQuestionId,
            question_text: questionText,
            question_type: questionType,
            answers,
            is_active: true,
            version: 1,
            previous_versions: [],
          });
          console.log(`[${INTERFACE}] New question created: ${hdQuestionId}`);
        }

        processedCount++;
      } catch (qErr: any) {
        errors.push(`Question processing error: ${qErr.message}`);
        console.error(`[${INTERFACE}] Question error:`, qErr);
      }
    }

    const hasErrors = errors.length > 0;
    await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
      processing_status: hasErrors && processedCount === 0 ? 'Failed' : 'Processed',
      http_status: 200,
      error_message: errors.length > 0 ? errors.join('; ') : undefined,
      duration_ms: Date.now() - startMs,
    });

    console.log(`[${INTERFACE}] Processed ${processedCount}/${rawQuestions.length} questions in ${Date.now() - startMs}ms`);

    return new Response(
      buildSurveyAck('Success', processedCount, `Processed ${processedCount} of ${rawQuestions.length} questions${errors.length > 0 ? `. Errors: ${errors.join('; ')}` : ''}`),
      { status: 200, headers: { 'Content-Type': 'application/xml' } }
    );

  } catch (error: any) {
    console.error(`[${INTERFACE}] Unhandled error:`, error);
    if (logId) {
      await base44.asServiceRole.entities.HDIntegrationLog.update(logId, {
        processing_status: 'Failed', http_status: 500,
        error_message: error.message, duration_ms: Date.now() - startMs,
      }).catch(() => {});
    }
    return new Response(buildErrorAck(INTERFACE, error.message), {
      status: 500, headers: { 'Content-Type': 'application/xml' }
    });
  }
});