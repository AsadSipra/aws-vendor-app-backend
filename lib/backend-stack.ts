import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';


export class BackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps){
    super(scope, id, props);

    // Create a DynamoDB table
    const vendorTable = new dynamodb.Table(this, 'VendorTable', {
      partitionKey: {
        name: 'vendorId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // NOT recommended for production code
    })

    // Create Lambda functions
    const lambdaEnv = {
      TABLE_NAME: vendorTable.tableName,
    };

    const createVendorLambda = new NodejsFunction(this, 'CreateVendorLambda', {
      entry: 'lambda/createVendor.ts',
      handler: 'handler',
      environment: lambdaEnv,
    });

    const getVendorsLambda = new NodejsFunction(this, 'GetVendorsLambda', {
      entry: 'lambda/getVendors.ts',
      handler: 'handler',
      environment: lambdaEnv,
    });

    const deleteVendorLambda = new NodejsFunction(this, 'DeleteVendorLambda', {
      entry: 'lambda/deleteVendor.ts',
      handler: 'handler',
      environment: lambdaEnv,
    });

    // Grant the Lambda functions permissions to access the DynamoDB table
    vendorTable.grantReadWriteData(createVendorLambda);
    vendorTable.grantReadData(getVendorsLambda);
    vendorTable.grantReadWriteData(deleteVendorLambda);

    // Create a Cognito User Pool
    const userPool = new cognito.UserPool(this, 'VendorUserPool', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      userVerification: {
        emailSubject: 'Verify your email for VendorTrackor!',
        emailBody: 'Hello {username}, Thanks for signing up to VendorTrackor! Your verification code is {####}',
        emailStyle: cognito.VerificationEmailStyle.CODE,
      },
    })

    // required to host the cognito internal auth endpoints
    userPool.addDomain('VendorUserPoolDomain', {
      cognitoDomain: {
        domainPrefix: `vendor-trackor-${this.account}`,
      },
    })

    const userPoolClient = userPool.addClient('VendorUserPoolClient')



    // Create an API Gateway REST API and authorizer
    const api = new apigateway.RestApi(this, 'VendorApi', {
      restApiName: 'Vendor Service',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization'],
      },
    });

    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'VendorApiAuthorizer', {
      cognitoUserPools: [userPool],
    })

    const authOptions = {
      authorizer, 
      authorizationType: apigateway.AuthorizationType.COGNITO,
    }

    // Create API Gateway resources and methods and attach the authorizer with options
    const vendorsResource = api.root.addResource('vendors');
    vendorsResource.addMethod('POST', new apigateway.LambdaIntegration(createVendorLambda), authOptions);
    vendorsResource.addMethod('GET', new apigateway.LambdaIntegration(getVendorsLambda), authOptions);
    vendorsResource.addMethod('DELETE', new apigateway.LambdaIntegration(deleteVendorLambda), authOptions);



    // s3 Bucket for hosting the frontend files

    const siteBucket = new s3.Bucket(this, "VendorFrontendBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // NOT recommended for production code
      autoDeleteObjects: true, // NOT recommended for production code
    })

    // CloudFront distribution for the frontend https and CDN

    const distribution = new cloudfront.Distribution(this, "VendorFrontendDistribution", {
      defaultBehavior: {
        origin: new origins.S3Origin(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      defaultRootObject: "index.html",
      errorResponses: [
        {
          // Handle 404 errors by redirecting to index.html for SPA routing
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
        },
      ],
    })

    // Deploy the frontend files to the S3 bucket

    new s3deploy.BucketDeployment(this, "DeployVendorFrontend", {
      sources: [s3deploy.Source.asset("../frontend/out")],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ["/*"], // clears all frontend cache on every deploy
    })


    // output the API endpoint and DynamoDB table name
    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: api.url,
      description: 'The endpoint of the Vendor API',
    })
    new cdk.CfnOutput(this, 'User Pool Id', {
      value: userPool.userPoolId,
      description: 'The ID of the Cognito User Pool',
    })
    new cdk.CfnOutput(this, 'User Pool Client Id', {
      value: userPoolClient.userPoolClientId,
      description: 'The ID of the Cognito User Pool Client',
    })

        new cdk.CfnOutput(this, 'CloudFrontURL', {
      value: `https://${distribution.distributionDomainName}`,
    });
    

    
  }
}