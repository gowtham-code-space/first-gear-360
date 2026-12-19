import * as service from './licensing.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const licenceCreate = commandController('licence-create', service.licenceCreate, 201);
export const licenceDocuments = commandController('licence-documents', service.licenceDocuments);
export const licenceIssueDemo = commandController('licence-issue-demo', service.licenceIssueDemo);
export const rtoBook = commandController('rto-book', service.rtoBook, 201);
export const rtoResult = commandController('rto-result', service.rtoResult);
export const licenceComplete = commandController('licence-complete', service.licenceComplete);
