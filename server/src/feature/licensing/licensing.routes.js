import {
  licenceCreateBody,
  licenceDocumentsBody,
  licenceIssueDemoBody,
  rtoBookBody,
  rtoResultBody,
  licenceCompleteBody,
} from './licensing.validation.js';
import { licencesResource, rtoTestsResource } from './licensing.model.js';
import * as controllers from './licensing.controller.js';

const licence = 'licence.manage';

export function registerLicensing({ browse, command }) {
  browse('/licences', [licence, 'learning.read_own'], licencesResource);
  browse('/rto-tests', [licence, 'learning.read_own'], rtoTestsResource);
  command('/enrollments/:id/licence', licence, licenceCreateBody, controllers.licenceCreate);
  command('/licences/:id/documents', licence, licenceDocumentsBody, controllers.licenceDocuments);
  command('/licences/:id/issue-learner-licence', licence, licenceIssueDemoBody, controllers.licenceIssueDemo);
  command('/licences/:id/tests', licence, rtoBookBody, controllers.rtoBook);
  command('/rto-tests/:id/result', licence, rtoResultBody, controllers.rtoResult);
  command('/licences/:id/complete', licence, licenceCompleteBody, controllers.licenceComplete);
}
